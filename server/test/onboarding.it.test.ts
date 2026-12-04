import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { OnboardingTour } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { OnboardingRepository } from '../src/modules/onboarding/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

function tour(mode: 'full' | 'skeleton', tag: string): OnboardingTour {
  const note = null;
  return {
    mode,
    status_reasons: mode === 'skeleton' ? ['llm_failed'] : [],
    generated_at: '2026-12-03T10:00:00.000Z',
    commit_sha: tag,
    index_sha: 'idx',
    files_indexed: 3,
    model: mode === 'full' ? { provider: 'openai', model: 'gpt-4o' } : null,
    architecture: { body: tag, diagram: null, note },
    critical_paths: { items: [], note },
    run_steps: { items: [], note },
    reading_path: { items: [], note },
    first_tasks: { items: [], note },
  };
}

d('onboarding repository (Testcontainers pg)', () => {
  let pg: PgFixture;
  let repo: OnboardingRepository;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    repo = new OnboardingRepository(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function newRepo(name: string) {
    const [row] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    return row!.id;
  }

  it('an empty slot takes a skeleton', async () => {
    const id = await newRepo('empty-slot');
    const r = await repo.saveRespectingFull(id, tour('skeleton', 's1'));
    expect(r.replaced).toBe(true);
    expect((await repo.find(workspaceId, id))?.commit_sha).toBe('s1');
  });

  it('skeleton over skeleton, full over skeleton and full over full all replace', async () => {
    const id = await newRepo('replace');
    await repo.saveRespectingFull(id, tour('skeleton', 's1'));
    expect((await repo.saveRespectingFull(id, tour('skeleton', 's2'))).replaced).toBe(true);
    expect((await repo.saveRespectingFull(id, tour('full', 'f1'))).stored.commit_sha).toBe('f1');
    expect((await repo.saveRespectingFull(id, tour('full', 'f2'))).replaced).toBe(true);
    expect((await repo.find(workspaceId, id))?.commit_sha).toBe('f2');
  });

  it('a skeleton never replaces a full tour and the full tour is returned', async () => {
    const id = await newRepo('keep-full');
    await repo.saveRespectingFull(id, tour('full', 'f1'));
    const r = await repo.saveRespectingFull(id, tour('skeleton', 's1'));
    expect(r.replaced).toBe(false);
    expect(r.stored.mode).toBe('full');
    expect(r.stored.commit_sha).toBe('f1');
    expect((await repo.find(workspaceId, id))?.mode).toBe('full');
  });

  it('find is workspace-scoped and treats an unparseable row as no tour', async () => {
    const id = await newRepo('scoped');
    await repo.saveRespectingFull(id, tour('full', 'f1'));
    expect(await repo.find('00000000-0000-4000-8000-000000000000', id)).toBeNull();
    await pg.handle.db.update(t.onboarding).set({ json: { nope: true } }).where(eq(t.onboarding.repoId, id));
    expect(await repo.find(workspaceId, id)).toBeNull();
  });

  it('deleting the repo cascades to its tour', async () => {
    const id = await newRepo('cascade');
    await repo.saveRespectingFull(id, tour('full', 'f1'));
    await pg.handle.db.delete(t.repos).where(eq(t.repos.id, id));
    const rows = await pg.handle.db.select().from(t.onboarding).where(eq(t.onboarding.repoId, id));
    expect(rows).toHaveLength(0);
  });
});
