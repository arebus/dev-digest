/**
 * GET /pulls/:id/blast — maps the repo-intel facade result for a PR of the
 * caller's workspace. Gated on Docker (Postgres).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { BlastRadius } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import type { BlastResult, RepoIntel } from '../src/modules/repo-intel/types.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const RESULT: BlastResult = {
  changedSymbols: [{ name: 'toDto', file: 'src/helpers.ts', kind: 'function' }],
  callers: [{ viaSymbol: 'toDto', file: 'src/routes.ts', symbol: 'list', line: 12, rank: 3 }],
  impactedEndpoints: ['GET /things'],
  factsByFile: { 'src/routes.ts': { endpoints: ['GET /things'], crons: [] } },
  degraded: false,
};

async function setupPr(db: PgFixture['handle']['db'], workspaceId: string, name: string) {
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 1,
      title: 'Change a helper',
      author: 'marisa.koch',
      branch: 'feat/helper',
      base: 'main',
      headSha: 'deadbeef',
      status: 'open',
    })
    .returning();
  await db
    .insert(t.prFiles)
    .values({ prId: pr!.id, path: 'src/helpers.ts', additions: 1, deletions: 0 });
  return { repo: repo!, pr: pr! };
}

d('blast radius route (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const getBlastRadius = vi.fn(async () => RESULT);

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await buildApp({
      config: { ...config(), repoIntelEnabled: true },
      db: pg.handle.db,
      overrides: {
        repoIntel: {
          getBlastRadius,
          getIndexState: async () => ({ status: 'full' }),
        } as unknown as RepoIntel,
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const blast = (prId: string) => app.inject({ method: 'GET', url: `/pulls/${prId}/blast` });

  it('200 with the mapped contract, calling the facade once', async () => {
    const { repo, pr } = await setupPr(pg.handle.db, workspaceId, 'blast');
    getBlastRadius.mockClear();

    const res = await blast(pr.id);

    expect(res.statusCode).toBe(200);
    expect(BlastRadius.parse(res.json())).toEqual({
      changed_symbols: [{ name: 'toDto', file: 'src/helpers.ts', kind: 'function' }],
      downstream: [
        {
          symbol: 'toDto',
          callers: [
            {
              name: 'list',
              file: 'src/routes.ts',
              line: 12,
              endpoints: ['GET /things'],
              crons: [],
            },
          ],
          endpoints_affected: ['GET /things'],
          crons_affected: [],
        },
      ],
      summary: '1 symbol · 1 caller · 1 endpoint · 0 crons',
      degraded: false,
      reason: null,
    });
    expect(getBlastRadius).toHaveBeenCalledTimes(1);
    expect(getBlastRadius).toHaveBeenCalledWith(repo.id, ['src/helpers.ts']);
  });

  it('404 for an unknown PR', async () => {
    const res = await blast('00000000-0000-4000-8000-000000000000');
    expect(res.statusCode).toBe(404);
  });

  it('404 for a PR of another workspace', async () => {
    const [otherWs] = await pg.handle.db
      .insert(t.workspaces)
      .values({ name: 'blast-tenant' })
      .returning();
    const { pr } = await setupPr(pg.handle.db, otherWs!.id, 'foreign-blast');
    getBlastRadius.mockClear();

    const res = await blast(pr.id);

    expect(res.statusCode).toBe(404);
    expect(getBlastRadius).not.toHaveBeenCalled();
  });
});
