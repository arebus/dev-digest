import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const UNKNOWN = '99999999-9999-4999-8999-999999999999';

d('onboarding routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let repoId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'onb-routes', fullName: 'acme/onb-routes' })
      .returning();
    repoId = repo!.id;
    // `development` registers the rate-limit plugin (it is skipped under `test`).
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'development' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { git: new MockGitClient({}) },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('GET returns no tour and the readiness of an uncloned repo', async () => {
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.tour).toBeNull();
    expect(body.readiness).toMatchObject({ cloned: false, stale: false, index_sha: '' });
    expect(body.readiness.model.provider).toBeTruthy();
  });

  it('unknown repo is 404 on both routes', async () => {
    expect((await app.inject({ method: 'GET', url: `/repos/${UNKNOWN}/onboarding` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/repos/${UNKNOWN}/onboarding/generate` })).statusCode).toBe(404);
  });

  it('generate without a clone is 409 repo_not_ready, then the 6th call in a minute is 429', async () => {
    const first = await app.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` });
    expect(first.statusCode).toBe(409);
    expect(first.json().error?.code ?? first.json().code).toBe('repo_not_ready');
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await app.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` })).statusCode);
    }
    expect(statuses).toContain(429);
  });
});
