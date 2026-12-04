import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import { ContextDocsRepository } from '../src/modules/context-docs/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('project context attachments (Testcontainers pg)', () => {
  let pg: PgFixture;
  let ws: string;
  let repo: ContextDocsRepository;
  let repoA: string;
  let repoB: string;

  const mkAgent = async (name: string, enabled = true) => {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: ws, name, provider: 'openai', model: 'm', systemPrompt: 's', enabled })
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
    repo = new ContextDocsRepository(pg.handle.db);
    repoA = (await mkRepo('ra')).id;
    repoB = (await mkRepo('rb')).id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('replaces the complete ordered list; repositories are independent', async () => {
    const a = await mkAgent('order');
    await repo.replacePaths('agent', a.id, repoA, ws, ['docs/b.md', 'docs/a.md', 'specs/c.md']);
    await repo.replacePaths('agent', a.id, repoB, ws, ['docs/z.md']);
    expect(await repo.listPaths('agent', a.id, repoA)).toEqual(['docs/b.md', 'docs/a.md', 'specs/c.md']);
    await repo.replacePaths('agent', a.id, repoA, ws, ['specs/c.md', 'docs/b.md']);
    expect(await repo.listPaths('agent', a.id, repoA)).toEqual(['specs/c.md', 'docs/b.md']);
    expect(await repo.listPaths('agent', a.id, repoB)).toEqual(['docs/z.md']);
    await repo.replacePaths('agent', a.id, repoA, ws, []);
    expect(await repo.listPaths('agent', a.id, repoA)).toEqual([]);
    expect(await repo.listPaths('agent', a.id, repoB)).toEqual(['docs/z.md']);
  });

  it('skill attachments are stored the same way', async () => {
    const s = await mkSkill('sk-order');
    await repo.replacePaths('skill', s.id, repoA, ws, ['docs/2.md', 'docs/1.md']);
    expect(await repo.listPaths('skill', s.id, repoA)).toEqual(['docs/2.md', 'docs/1.md']);
    expect(await repo.listPaths('skill', s.id, repoB)).toEqual([]);
  });

  it('changing attachments does not change the agent or skill version; disabled owners are editable', async () => {
    const a = await mkAgent('disabled-agent', false);
    const s = await mkSkill('disabled-skill', false);
    await repo.replacePaths('agent', a.id, repoA, ws, ['docs/a.md']);
    await repo.replacePaths('skill', s.id, repoA, ws, ['docs/a.md']);
    const [a2] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.id, a.id));
    const [s2] = await pg.handle.db.select().from(t.skills).where(eq(t.skills.id, s.id));
    expect(a2!.version).toBe(a.version);
    expect(s2!.version).toBe(s.version);
    expect(await repo.listPaths('agent', a.id, repoA)).toEqual(['docs/a.md']);
  });

  it('cascades on agent, skill and repository delete', async () => {
    const a = await mkAgent('cascade-agent');
    const s = await mkSkill('cascade-skill');
    const r = await mkRepo('cascade-repo');
    await repo.replacePaths('agent', a.id, r.id, ws, ['docs/a.md']);
    await repo.replacePaths('skill', s.id, r.id, ws, ['docs/a.md']);
    const a2 = await mkAgent('cascade-agent-2');
    await repo.replacePaths('agent', a2.id, repoA, ws, ['docs/a.md']);
    await pg.handle.db.delete(t.agents).where(eq(t.agents.id, a2.id));
    expect(await pg.handle.db.select().from(t.agentContextDocs).where(eq(t.agentContextDocs.agentId, a2.id))).toEqual([]);
    await pg.handle.db.delete(t.repos).where(eq(t.repos.id, r.id));
    expect(await pg.handle.db.select().from(t.agentContextDocs).where(eq(t.agentContextDocs.repoId, r.id))).toEqual([]);
    expect(await pg.handle.db.select().from(t.skillContextDocs).where(eq(t.skillContextDocs.repoId, r.id))).toEqual([]);
    const r2 = await mkRepo('cascade-repo-2');
    await repo.replacePaths('skill', s.id, r2.id, ws, ['docs/a.md']);
    await pg.handle.db.delete(t.skills).where(eq(t.skills.id, s.id));
    expect(await pg.handle.db.select().from(t.skillContextDocs).where(eq(t.skillContextDocs.skillId, s.id))).toEqual([]);
  });

  it('inheritedForAgent lists linked enabled skills in link order', async () => {
    const a = await mkAgent('inh');
    const s1 = await mkSkill('inh-1');
    const s2 = await mkSkill('inh-2');
    const off = await mkSkill('inh-off', false);
    await pg.handle.db.insert(t.agentSkills).values([
      { agentId: a.id, skillId: s2.id, order: 0 },
      { agentId: a.id, skillId: s1.id, order: 1 },
      { agentId: a.id, skillId: off.id, order: 2 },
    ]);
    await repo.replacePaths('skill', s1.id, repoA, ws, ['docs/x.md', 'docs/y.md']);
    await repo.replacePaths('skill', off.id, repoA, ws, ['docs/off.md']);
    const r = await repo.inheritedForAgent(a.id, repoA);
    expect(r.map((x) => [x.skillName, x.paths])).toEqual([
      ['inh-2', []],
      ['inh-1', ['docs/x.md', 'docs/y.md']],
    ]);
  });

  it('usedByCounts counts distinct enabled agents directly or through enabled skills', async () => {
    const r = (await mkRepo('used-by')).id;
    const direct = await mkAgent('ub-direct');
    const both = await mkAgent('ub-both');
    const viaSkill = await mkAgent('ub-skill');
    const offAgent = await mkAgent('ub-off', false);
    const viaOffSkill = await mkAgent('ub-offskill');
    const sk = await mkSkill('ub-sk');
    const skOff = await mkSkill('ub-sk-off', false);
    await repo.replacePaths('agent', direct.id, r, ws, ['docs/a.md']);
    await repo.replacePaths('agent', both.id, r, ws, ['docs/a.md']);
    await repo.replacePaths('agent', offAgent.id, r, ws, ['docs/a.md', 'docs/only-off.md']);
    await repo.replacePaths('skill', sk.id, r, ws, ['docs/a.md', 'docs/s.md']);
    await repo.replacePaths('skill', skOff.id, r, ws, ['docs/never.md']);
    await pg.handle.db.insert(t.agentSkills).values([
      { agentId: both.id, skillId: sk.id, order: 0 },
      { agentId: viaSkill.id, skillId: sk.id, order: 0 },
      { agentId: viaOffSkill.id, skillId: skOff.id, order: 0 },
    ]);
    const counts = await repo.usedByCounts(ws, r);
    expect(counts.get('docs/a.md')).toBe(3); // direct, both (once), viaSkill
    expect(counts.get('docs/s.md')).toBe(2); // both, viaSkill
    expect(counts.has('docs/only-off.md')).toBe(false);
    expect(counts.has('docs/never.md')).toBe(false);
  });

  it('PUT /settings with invalid Project Context values is 422 and leaves the settings unchanged', async () => {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    const app = await buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
    const good = await app.inject({
      method: 'PUT',
      url: '/settings',
      payload: { context_docs_globs: ['notes/**/*.md'], context_docs_max_doc_tokens: 600, context_docs_max_run_tokens: 2000 },
    });
    expect(good.statusCode).toBe(200);
    for (const bad of [{ context_docs_globs: ['x.txt'] }, { context_docs_max_doc_tokens: 700 }]) {
      expect((await app.inject({ method: 'PUT', url: '/settings', payload: bad })).statusCode).toBe(422);
    }
    const after = (await app.inject({ method: 'GET', url: '/settings' })).json();
    expect(after.context_docs_globs).toEqual(['notes/**/*.md']);
    expect(after.context_docs_max_doc_tokens).toBe(600);
    expect(after.context_docs_max_run_tokens).toBe(2000);
    await app.close();
  });
});
