import { describe, it, expect, vi } from 'vitest';
import { BlastService } from '../src/modules/blast/service.js';
import type { BlastResult } from '../src/modules/repo-intel/types.js';
import type { Container } from '../src/platform/container.js';

const RESULT: BlastResult = {
  changedSymbols: [{ name: 'a', file: 'src/a.ts', kind: 'function' }],
  callers: [{ viaSymbol: 'a', file: 'src/x.ts', symbol: 'listX', line: 3, rank: 1 }],
  impactedEndpoints: ['GET /x'],
  factsByFile: { 'src/x.ts': { endpoints: ['GET /x'], crons: [] } },
  degraded: false,
};

function setup(
  opts: {
    pull?: boolean;
    prFiles?: string[];
    diffFiles?: string[] | Error;
    result?: BlastResult;
    enabled?: boolean;
    status?: 'full' | 'partial';
  } = {},
) {
  const getBlastRadius = vi.fn(async () => opts.result ?? RESULT);
  const diff = vi.fn(async () => {
    if (opts.diffFiles instanceof Error) throw opts.diffFiles;
    return { raw: '', files: (opts.diffFiles ?? []).map((path) => ({ path })) };
  });
  const container = {
    config: { repoIntelEnabled: opts.enabled ?? true },
    reviewRepo: {
      getPull: async () =>
        opts.pull === false
          ? undefined
          : { id: 'pr1', repoId: 'repo1', base: 'main', headSha: 'abc' },
      getRepo: async () => ({ owner: 'acme', name: 'api' }),
      getPrFiles: async () => (opts.prFiles ?? ['src/a.ts']).map((path) => ({ path })),
    },
    git: { diff },
    repoIntel: {
      getBlastRadius,
      getIndexState: async () => ({ status: opts.status ?? 'full' }),
    },
  } as unknown as Container;
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { service: new BlastService(container), getBlastRadius, diff, logger };
}

describe('BlastService.getForPull', () => {
  it('maps one facade call over the stored files and logs once', async () => {
    const { service, getBlastRadius, diff, logger } = setup();
    const blast = await service.getForPull('ws', 'pr1', logger);

    expect(blast.downstream[0]).toMatchObject({ symbol: 'a', endpoints_affected: ['GET /x'] });
    expect(getBlastRadius).toHaveBeenCalledTimes(1);
    expect(getBlastRadius).toHaveBeenCalledWith('repo1', ['src/a.ts']);
    expect(diff).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info.mock.calls[0]![0]).toEqual({
      prId: 'pr1',
      repoId: 'repo1',
      files: 1,
      source: 'persistent_index',
      degraded: false,
      reason: null,
      symbols: 1,
      callers: 1,
    });
  });

  it('reports a partial index although the facade answered from it', async () => {
    const { service, logger } = setup({ status: 'partial' });
    const blast = await service.getForPull('ws', 'pr1', logger);

    expect(blast).toMatchObject({ degraded: true, reason: 'index_partial' });
    expect(blast.downstream).toHaveLength(1);
    expect(logger.info.mock.calls[0]![0]).toMatchObject({ source: 'persistent_index' });
  });

  it('404s an unknown PR without touching the index', async () => {
    const { service, getBlastRadius } = setup({ pull: false });
    await expect(service.getForPull('ws', 'pr1')).rejects.toMatchObject({ statusCode: 404 });
    expect(getBlastRadius).not.toHaveBeenCalled();
  });

  it('falls back to the git diff, and to no files when it fails', async () => {
    const fromDiff = setup({ prFiles: [], diffFiles: ['src/b.ts'] });
    await fromDiff.service.getForPull('ws', 'pr1');
    expect(fromDiff.getBlastRadius).toHaveBeenCalledWith('repo1', ['src/b.ts']);

    const noClone = setup({ prFiles: [], diffFiles: new Error('no clone') });
    await noClone.service.getForPull('ws', 'pr1');
    expect(noClone.getBlastRadius).toHaveBeenCalledWith('repo1', []);
  });

  it('logs the fallback source and reports flag_off', async () => {
    const { service, logger } = setup({
      enabled: false,
      result: { ...RESULT, factsByFile: undefined, degraded: true, reason: 'no_data' },
    });
    const blast = await service.getForPull('ws', 'pr1', logger);

    expect(blast).toMatchObject({ degraded: true, reason: 'flag_off' });
    expect(logger.info.mock.calls[0]![0]).toMatchObject({
      source: 'fallback',
      degraded: true,
      reason: 'flag_off',
    });
  });
});
