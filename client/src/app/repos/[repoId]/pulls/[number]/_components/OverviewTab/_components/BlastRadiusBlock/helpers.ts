import type { BlastRadius } from "@devdigest/shared";
import type { STAT_KEYS } from "./constants";

/** Stat-row counts. Endpoints and crons count once across symbols. */
export function blastStats(blast: BlastRadius): Record<(typeof STAT_KEYS)[number], number> {
  const { changed_symbols, downstream } = blast;
  return {
    symbols: changed_symbols.length,
    callers: downstream.reduce((n, d) => n + d.callers.length, 0),
    endpoints: new Set(downstream.flatMap((d) => d.endpoints_affected)).size,
    crons: new Set(downstream.flatMap((d) => d.crons_affected)).size,
  };
}
