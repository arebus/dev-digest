import { describe, it, expect } from 'vitest';
import { BlastRadius } from '@devdigest/shared';
import { blastSummary, toBlastRadius } from '../src/modules/blast/helpers.js';
import type { BlastCallerRow, BlastResult } from '../src/modules/repo-intel/types.js';

const caller = (
  viaSymbol: string,
  file: string,
  line: number,
  rank = 0,
  symbol = 'fn',
): BlastCallerRow => ({ viaSymbol, file, line, rank, symbol });

const sym = (name: string, file: string) => ({ name, file, kind: 'function' });

const result = (overrides: Partial<BlastResult> = {}): BlastResult => ({
  changedSymbols: [],
  callers: [],
  impactedEndpoints: [],
  degraded: false,
  ...overrides,
});

const map = (
  overrides: Partial<BlastResult> = {},
  flagOff = false,
  index: Parameters<typeof toBlastRadius>[1]['index'] = { status: 'full' },
) => toBlastRadius(result(overrides), { flagOff, index });

describe('toBlastRadius', () => {
  it('lets the index state name why the map is incomplete', () => {
    expect(map({}, false, { status: 'partial' })).toMatchObject({
      degraded: true,
      reason: 'index_partial',
    });
    const fallback = { degraded: true, reason: 'no_data' } as const;
    expect(
      map(fallback, false, { status: 'degraded', degradedReason: 'repo_too_large' }).reason,
    ).toBe('repo_too_large');
    expect(map(fallback, false, { status: 'failed' }).reason).toBe('index_failed');
  });

  it('groups callers per changed symbol and attributes endpoints and crons', () => {
    const blast = map({
      changedSymbols: [sym('a', 'src/a.ts'), sym('b', 'src/b.ts'), sym('unused', 'src/a.ts')],
      callers: [
        caller('a', 'src/x.ts', 3, 1, 'listX'),
        caller('b', 'src/y.ts', 7, 2, 'runY'),
        caller('a', 'src/y.ts', 9, 2, 'runY'),
      ],
      factsByFile: {
        'src/x.ts': { endpoints: ['GET /x', 'GET /a', 'GET /x'], crons: [] },
        'src/y.ts': { endpoints: ['GET /a'], crons: ['nightly'] },
      },
    });

    expect(BlastRadius.parse(blast)).toEqual(blast);
    expect(blast.changed_symbols.map((s) => s.name)).toEqual(['a', 'b', 'unused']);
    expect(blast.downstream).toEqual([
      {
        symbol: 'a',
        callers: [
          { name: 'runY', file: 'src/y.ts', line: 9, endpoints: ['GET /a'], crons: ['nightly'] },
          { name: 'listX', file: 'src/x.ts', line: 3, endpoints: ['GET /a', 'GET /x'], crons: [] },
        ],
        endpoints_affected: ['GET /a', 'GET /x'],
        crons_affected: ['nightly'],
      },
      {
        symbol: 'b',
        callers: [{ name: 'runY', file: 'src/y.ts', line: 7, endpoints: ['GET /a'], crons: ['nightly'] }],
        endpoints_affected: ['GET /a'],
        crons_affected: ['nightly'],
      },
    ]);
    // Endpoints and crons are counted once across symbols.
    expect(blast.summary).toBe('3 symbols · 3 callers · 2 endpoints · 1 cron');
    expect(blast).toMatchObject({ degraded: false, reason: null });
  });

  it("drops callers in the symbol's own declaring file", () => {
    const blast = map({
      changedSymbols: [sym('a', 'src/a.ts')],
      callers: [caller('a', 'src/a.ts', 4)],
      factsByFile: { 'src/a.ts': { endpoints: ['GET /a'], crons: [] } },
    });
    expect(blast.downstream).toEqual([]);
    expect(blast.summary).toBe('1 symbol · 0 callers · 0 endpoints · 0 crons');
  });

  it('sorts symbols by max rank, caller count, name; callers by rank, file, line', () => {
    const blast = map({
      callers: [
        caller('zeta', 'src/z.ts', 1, 1),
        caller('beta', 'src/b.ts', 1, 1),
        caller('alpha', 'src/a.ts', 1, 1),
        caller('many', 'src/n.ts', 20, 1),
        caller('many', 'src/n.ts', 5, 1),
        caller('many', 'src/m.ts', 30, 1),
        caller('top', 'src/t.ts', 1, 9),
      ],
    });
    expect(blast.downstream.map((d) => d.symbol)).toEqual(['top', 'many', 'alpha', 'beta', 'zeta']);
    expect(blast.downstream[1]!.callers.map((c) => `${c.file}:${c.line}`)).toEqual([
      'src/m.ts:30',
      'src/n.ts:5',
      'src/n.ts:20',
    ]);
  });

  it('has no endpoints or crons without factsByFile', () => {
    const blast = map({
      callers: [caller('a', 'src/x.ts', 1)],
      impactedEndpoints: ['GET /x'],
      degraded: true,
      reason: 'index_partial',
    });
    expect(blast.downstream[0]).toMatchObject({ endpoints_affected: [], crons_affected: [] });
    expect(blast.downstream[0]!.callers[0]).toMatchObject({ endpoints: [], crons: [] });
    expect(blast).toMatchObject({ degraded: true, reason: 'index_partial' });
  });

  it('normalises degraded and reason', () => {
    expect(map({ degraded: undefined })).toMatchObject({ degraded: false, reason: null });
    expect(map({ degraded: false, reason: 'no_data' })).toMatchObject({ reason: null });
    expect(map({ degraded: true })).toMatchObject({ degraded: true, reason: 'no_data' });
    expect(map({ degraded: true, reason: 'no_data' }, true)).toMatchObject({
      degraded: true,
      reason: 'flag_off',
    });
  });
});

describe('blastSummary', () => {
  it('pluralises per count', () => {
    expect(blastSummary({ symbols: 2, callers: 14, endpoints: 3, crons: 1 })).toBe(
      '2 symbols · 14 callers · 3 endpoints · 1 cron',
    );
  });
});
