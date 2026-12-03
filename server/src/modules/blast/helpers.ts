import { BlastDegradedReason, type BlastRadius, type DownstreamImpact } from '@devdigest/shared';
import type { BlastCallerRow, BlastResult, IndexState } from '../repo-intel/types.js';

export interface BlastCounts {
  symbols: number;
  callers: number;
  endpoints: number;
  crons: number;
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** "2 symbols · 14 callers · 3 endpoints · 1 cron" */
export function blastSummary({ symbols, callers, endpoints, crons }: BlastCounts): string {
  return [
    plural(symbols, 'symbol'),
    plural(callers, 'caller'),
    plural(endpoints, 'endpoint'),
    plural(crons, 'cron'),
  ].join(' · ');
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const union = (values: string[]) => [...new Set(values)].sort(compare);

const byImportance = (a: BlastCallerRow, b: BlastCallerRow) =>
  b.rank - a.rank || compare(a.file, b.file) || a.line - b.line;

/**
 * Why the map may be incomplete, or null. The facade answers a `partial` index
 * with `degraded: false`, and its fallback always says `no_data`, so the index
 * state wins over the result when it knows better.
 */
function degradedReason(
  result: BlastResult,
  { flagOff, index }: BlastOptions,
): BlastDegradedReason | null {
  if (flagOff) return 'flag_off';
  if (index.status === 'partial') return 'index_partial';
  if (index.status === 'failed' || index.status === 'degraded') {
    // The stored reason is free text in the DB; only pass known values on.
    const stored = BlastDegradedReason.safeParse(index.degradedReason);
    return stored.success ? stored.data : 'index_failed';
  }
  return result.degraded ? (result.reason ?? 'no_data') : null;
}

export interface BlastOptions {
  flagOff: boolean;
  index: Pick<IndexState, 'status' | 'degradedReason'>;
}

/**
 * Group the facade's flat caller rows under the changed symbol they reach.
 * Symbols without callers get no `downstream` entry.
 */
export function toBlastRadius(result: BlastResult, opts: BlastOptions): BlastRadius {
  const declaredIn = new Map<string, Set<string>>();
  for (const s of result.changedSymbols) {
    const files = declaredIn.get(s.name) ?? new Set<string>();
    declaredIn.set(s.name, files.add(s.file));
  }

  const groups = new Map<string, BlastCallerRow[]>();
  for (const row of result.callers) {
    if (declaredIn.get(row.viaSymbol)?.has(row.file)) continue;
    const rows = groups.get(row.viaSymbol) ?? [];
    rows.push(row);
    groups.set(row.viaSymbol, rows);
  }

  const downstream: DownstreamImpact[] = [...groups]
    .map(([symbol, rows]) => ({ symbol, rows: [...rows].sort(byImportance) }))
    // `rows` is sorted by rank, so the first one carries the maximum.
    .sort(
      (a, b) =>
        b.rows[0]!.rank - a.rows[0]!.rank ||
        b.rows.length - a.rows.length ||
        compare(a.symbol, b.symbol),
    )
    .map(({ symbol, rows }) => {
      const facts = rows.map((r) => result.factsByFile?.[r.file]);
      return {
        symbol,
        callers: rows.map((r, i) => ({
          name: r.symbol,
          file: r.file,
          line: r.line,
          endpoints: union(facts[i]?.endpoints ?? []),
          crons: union(facts[i]?.crons ?? []),
        })),
        endpoints_affected: union(facts.flatMap((f) => f?.endpoints ?? [])),
        crons_affected: union(facts.flatMap((f) => f?.crons ?? [])),
      };
    });

  const reason = degradedReason(result, opts);

  return {
    changed_symbols: result.changedSymbols.map(({ name, file, kind }) => ({ name, file, kind })),
    downstream,
    summary: blastSummary({
      symbols: result.changedSymbols.length,
      callers: downstream.reduce((n, d) => n + d.callers.length, 0),
      endpoints: new Set(downstream.flatMap((d) => d.endpoints_affected)).size,
      crons: new Set(downstream.flatMap((d) => d.crons_affected)).size,
    }),
    degraded: reason !== null,
    reason,
  };
}
