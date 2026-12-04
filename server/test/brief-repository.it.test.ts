import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { PrBrief } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { BriefRepository } from '../src/modules/brief/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const brief = (summary: string): PrBrief => ({
  summary,
  risks: { risks: [] },
  review_focus: [{ file: 'src/a.ts', line: 3, reason: 'check' }],
  head_sha: 'abc1234',
  generated_at: '2026-12-04T10:00:00.000Z',
  provider: 'openai',
  model: 'gpt-4.1',
  tokens_in: 10,
  tokens_out: 5,
  cost_usd: 0.01,
  missing_inputs: [],
});

d('BriefRepository (Testcontainers pg)', () => {
  let pg: PgFixture;
  let repo: BriefRepository;
  let ws: string;
  let otherWs: string;
  let prId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [w] = await pg.handle.db.select().from(t.workspaces);
    ws = w!.id;
    const [o] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    otherWs = o!.id;
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'o', name: 'brief', fullName: 'o/brief' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({ workspaceId: ws, repoId: r!.id, number: 1, title: 'T', author: 'a', branch: 'b', base: 'main', headSha: 'abc1234' })
      .returning();
    prId = pr!.id;
    repo = new BriefRepository(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('returns null before anything is saved', async () => {
    expect(await repo.find(ws, prId)).toBeNull();
  });

  it('round-trips a saved brief and replaces it on a second save', async () => {
    await repo.save(prId, brief('first'));
    expect(await repo.find(ws, prId)).toEqual(brief('first'));
    await repo.save(prId, brief('second'));
    expect((await repo.find(ws, prId))?.summary).toBe('second');
  });

  it('a foreign workspace sees nothing', async () => {
    expect(await repo.find(otherWs, prId)).toBeNull();
  });

  it('a row that does not parse under the contract counts as none', async () => {
    await pg.handle.db
      .update(t.prBrief)
      .set({ json: { intent: { intent: 'old', in_scope: [], out_of_scope: [] }, risks: { risks: [] } } })
      .where(eq(t.prBrief.prId, prId));
    expect(await repo.find(ws, prId)).toBeNull();
  });
});
