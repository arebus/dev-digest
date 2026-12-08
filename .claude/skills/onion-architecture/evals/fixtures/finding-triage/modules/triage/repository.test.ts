import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPg, type PgHandle } from '../../../test/helpers/pg.js';
import { TriageRepository } from './repository.js';

let pg: PgHandle;

beforeAll(async () => {
  pg = await startPg();
}, 60_000);

afterAll(async () => {
  await pg.stop();
});

describe('TriageRepository', () => {
  it('upserts state and keeps one row per finding', async () => {
    const repo = new TriageRepository(pg.db);
    await repo.setState(pg.workspaceId, pg.findingId, 'accepted');
    await repo.setState(pg.workspaceId, pg.findingId, 'fixed');
    expect(await repo.get(pg.workspaceId, pg.findingId)).toEqual({ findingId: pg.findingId, state: 'fixed' });
  });
});
