import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import type { Container } from '../src/platform/container.js';
import { ContextDocsRepository } from '../src/modules/context-docs/repository.js';
import { ContextDocsService } from '../src/modules/context-docs/service.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('attachedForRepo (Testcontainers pg)', () => {
  let pg: PgFixture;
  let ws: string;
  let otherWs: string;
  let repoId: string;
  let clone: string;
  let service: ContextDocsService;
  let store: ContextDocsRepository;

  const mkAgent = async (workspaceId: string, name: string, enabled = true) => {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openai', model: 'm', systemPrompt: 's', enabled })
      .returning();
    return a!;
  };
  const mkSkill = async (name: string, enabled = true) => {
    const [s] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: ws, name, description: 'd', type: 'custom', source: 'manual', body: 'b', enabled })
      .returning();
    return s!;
  };
  const mkRepo = async (name: string) => {
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'o', name, fullName: `o/${name}` })
      .returning();
    return r!;
  };

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [w] = await pg.handle.db.select().from(t.workspaces);
    ws = w!.id;
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    otherWs = other!.id;
    repoId = (await mkRepo('attached')).id;
    clone = await mkdtemp(join(tmpdir(), 'dd-attached-'));
    await mkdir(join(clone, 'docs'), { recursive: true });
    await writeFile(join(clone, 'docs/a.md'), 'A text');
    await writeFile(join(clone, 'docs/b.md'), 'B text');
    store = new ContextDocsRepository(pg.handle.db);
    service = new ContextDocsService({} as Container, store);
  });
  afterAll(async () => {
    await rm(clone, { recursive: true, force: true });
    await pg?.stop();
  });

  it('unions enabled agents and enabled skills, de-duplicated and ordered by path; excludes the rest', async () => {
    const a1 = await mkAgent(ws, 'att-1');
    const a2 = await mkAgent(ws, 'att-2');
    const off = await mkAgent(ws, 'att-off', false);
    const foreign = await mkAgent(otherWs, 'att-foreign');
    const skillOn = await mkSkill('att-skill-on');
    const skillOff = await mkSkill('att-skill-off', false);
    await pg.handle.db.insert(t.agentSkills).values([
      { agentId: a2.id, skillId: skillOn.id, order: 0 },
      { agentId: a2.id, skillId: skillOff.id, order: 1 },
    ]);
    await store.replacePaths('agent', a1.id, repoId, ws, ['docs/b.md', 'docs/a.md']);
    await store.replacePaths('agent', a2.id, repoId, ws, ['docs/b.md']);
    await store.replacePaths('agent', off.id, repoId, ws, ['docs/disabled-agent.md']);
    await store.replacePaths('agent', foreign.id, repoId, otherWs, ['docs/foreign.md']);
    await store.replacePaths('skill', skillOn.id, repoId, ws, ['docs/z-skill.md']);
    await store.replacePaths('skill', skillOff.id, repoId, ws, ['docs/disabled-skill.md']);

    expect(await store.attachedPaths(ws, repoId)).toEqual(['docs/a.md', 'docs/b.md', 'docs/z-skill.md']);
  });

  it('reads each document from the clone; a missing file has null text', async () => {
    const res = await service.attachedForRepo(ws, { id: repoId, clonePath: clone });
    expect(res.cloneOk).toBe(true);
    expect(res.docs).toEqual([
      { path: 'docs/a.md', text: 'A text' },
      { path: 'docs/b.md', text: 'B text' },
      { path: 'docs/z-skill.md', text: null },
    ]);
  });

  it('without a clone reports cloneOk false and reads nothing', async () => {
    const none = await service.attachedForRepo(ws, { id: repoId, clonePath: null });
    expect(none.cloneOk).toBe(false);
    expect(none.docs.every((x) => x.text === null)).toBe(true);
    const gone = await service.attachedForRepo(ws, { id: repoId, clonePath: join(clone, 'nope') });
    expect(gone.cloneOk).toBe(false);
  });
});
