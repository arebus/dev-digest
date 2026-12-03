/**
 * GET /pulls/lookup — resolve `owner/name` + PR number to ids from persisted
 * data only. Gated on Docker (Postgres).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { PullLookup } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

async function setupPr(
  db: PgFixture['handle']['db'],
  workspaceId: string,
  name: string,
  number: number,
) {
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'Acme', name, fullName: `Acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number,
      title: 'Add rate limiting',
      author: 'marisa.koch',
      branch: 'feat/rl',
      base: 'main',
      headSha: 'deadbeef',
      status: 'open',
    })
    .returning();
  return { repo: repo!, pr: pr! };
}

d('PR lookup route (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const github = new MockGitHubClient();
  const listSpy = vi.spyOn(github, 'listPullRequests');
  const getSpy = vi.spyOn(github, 'getPullRequest');

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await buildApp({ config: config(), db: pg.handle.db, overrides: { github } });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const lookup = (repo: string, number: number) =>
    app.inject({ method: 'GET', url: '/pulls/lookup', query: { repo, number: String(number) } });

  it('resolves repo (case-insensitive) + number without calling GitHub', async () => {
    const { repo, pr } = await setupPr(pg.handle.db, workspaceId, 'Lookup', 42);

    const res = await lookup('acme/LOOKUP', 42);

    expect(res.statusCode).toBe(200);
    expect(PullLookup.parse(res.json())).toEqual({
      repo_id: repo.id,
      pr_id: pr.id,
      number: 42,
      title: 'Add rate limiting',
      status: 'open',
    });
    expect(listSpy).not.toHaveBeenCalled();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('404 repo_not_found / pr_not_found', async () => {
    await setupPr(pg.handle.db, workspaceId, 'missing', 1);

    const noRepo = await lookup('acme/nope', 1);
    expect(noRepo.statusCode).toBe(404);
    expect(noRepo.json().error.code).toBe('repo_not_found');

    const noPr = await lookup('acme/missing', 999);
    expect(noPr.statusCode).toBe(404);
    expect(noPr.json().error.code).toBe('pr_not_found');
  });

  it('does not see a repo of another workspace', async () => {
    const [otherWs] = await pg.handle.db
      .insert(t.workspaces)
      .values({ name: 'lookup-tenant' })
      .returning();
    await setupPr(pg.handle.db, otherWs!.id, 'foreign', 5);

    const res = await lookup('acme/foreign', 5);

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('repo_not_found');
  });
});
