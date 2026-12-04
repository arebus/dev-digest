import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { BRIEF_SCHEMA_NAME } from '../src/modules/brief/constants.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const UNKNOWN = '99999999-9999-4999-8999-999999999999';

d('brief routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let prId: string;
  let foreignPrId: string;
  const llm = new MockLLMProvider('openai', {
    structuredBySchema: {
      [BRIEF_SCHEMA_NAME]: {
        summary: 'Adds rate limiting.',
        risks: [],
        review_focus: [{ file: 'src/config.ts', line: 11, reason: 'key' }],
      },
    },
  });

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const mkPr = async (workspaceId: string, name: string) => {
      const [repo] = await pg.handle.db
        .insert(t.repos)
        .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
        .returning();
      const [pr] = await pg.handle.db
        .insert(t.pullRequests)
        .values({ workspaceId, repoId: repo!.id, number: 482, title: 'T', author: 'a', branch: 'b', base: 'main', headSha: 'head1' })
        .returning();
      return pr!.id;
    };
    prId = await mkPr(ws!.id, 'brief-routes');
    foreignPrId = await mkPr(other!.id, 'brief-foreign');
    // `development` registers the rate-limit plugin (it is skipped under `test`).
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'development' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { git: new MockGitClient({}), github: new MockGitHubClient({}), llm: { openai: llm } },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('GET with no stored brief is 200 { brief: null, stale: false, current_head_sha }', async () => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null, stale: false, current_head_sha: 'head1' });
    expect(llm.calls).toHaveLength(0);
  });

  it('unknown PR and a PR of another workspace are 404 on both routes', async () => {
    for (const id of [UNKNOWN, foreignPrId]) {
      expect((await app.inject({ method: 'GET', url: `/pulls/${id}/brief` })).statusCode).toBe(404);
      expect((await app.inject({ method: 'POST', url: `/pulls/${id}/brief` })).statusCode).toBe(404);
    }
  });

  it('POST generates and stores; GET returns it and flags it stale once the head moves', async () => {
    const post = await app.inject({ method: 'POST', url: `/pulls/${prId}/brief` });
    expect(post.statusCode).toBe(200);
    expect(post.json()).toMatchObject({ stale: false, current_head_sha: 'head1', brief: { summary: 'Adds rate limiting.', head_sha: 'head1' } });

    const get = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(get.json().stale).toBe(false);

    await pg.handle.db.update(t.pullRequests).set({ headSha: 'head2' }).where(eq(t.pullRequests.id, prId));
    const stale = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(stale.json()).toMatchObject({ stale: true, current_head_sha: 'head2' });
  });

  it('the 6th POST in a minute is 429', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await app.inject({ method: 'POST', url: `/pulls/${prId}/brief` })).statusCode);
    }
    expect(statuses).toContain(429);
  });
});
