import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Container } from '../src/platform/container.js';
import { ContextDocsService } from '../src/modules/context-docs/service.js';
import type { ContextDocsStore } from '../src/modules/context-docs/types.js';
import * as contained from '../src/platform/contained-read.js';
import { MockGitClient } from '../src/adapters/mocks.js';

const WS = 'ws-1';
const REPO = 'repo-1';

function makeStore(over: Partial<ContextDocsStore> = {}, settings: { key: string; value: unknown }[] = []) {
  const attached = new Map<string, string[]>();
  const store: ContextDocsStore = {
    listPaths: async (kind, id) => attached.get(`${kind}:${id}`) ?? [],
    replacePaths: async (kind, id, _r, _w, paths) => void attached.set(`${kind}:${id}`, paths),
    inheritedForAgent: async () => [],
    usedByCounts: async () => new Map(),
    settingsRows: async () => settings,
    ...over,
  };
  return store;
}

describe('ContextDocsService', () => {
  let base: string;
  let clone: string;
  let repoRow: { id: string; owner: string; name: string; clonePath: string | null };

  const container = (): Container =>
    ({
      reposRepo: { getById: async (_w: string, id: string) => (id === REPO ? repoRow : undefined) },
      agentsRepo: { getById: async (_w: string, id: string) => (id === 'agent-1' ? { id, name: 'Agent' } : undefined) },
      skillsRepo: { getById: async (_w: string, id: string) => (id === 'skill-1' ? { id } : undefined) },
      tokenizer: { count: (s: string) => Math.ceil(s.length / 4) },
      git: new MockGitClient({ head: 'abc123' }),
      db: {},
    }) as unknown as Container;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-cdocs-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'docs'), { recursive: true });
    await mkdir(join(clone, 'specs'), { recursive: true });
    await mkdir(join(clone, 'node_modules', 'p', 'docs'), { recursive: true });
    await mkdir(join(clone, 'notes'), { recursive: true });
    await writeFile(join(clone, 'docs', 'b.md'), 'bravo');
    await writeFile(join(clone, 'docs', 'a.md'), '# alpha');
    await writeFile(join(clone, 'specs', 'empty.md'), '   \n');
    await writeFile(join(clone, 'docs', 'bad.md'), Buffer.from([0xff, 0xfe, 0x41]));
    await writeFile(join(clone, 'docs', 'huge.md'), 'x'.repeat(2 * 1024 * 1024 + 1));
    await writeFile(join(clone, 'notes', 'n.md'), 'note');
    await writeFile(join(clone, 'node_modules', 'p', 'docs', 'x.md'), 'x');
    await writeFile(join(base, 'secret.md'), 'secret');
    await symlink(join(base, 'secret.md'), join(clone, 'docs', 'link.md'));
    repoRow = { id: REPO, owner: 'o', name: 'r', clonePath: clone };
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(base, { recursive: true, force: true });
  });

  it('lists sorted docs; excludes node_modules, symlink escape, >2MB, invalid UTF-8; empty is 0 tokens', async () => {
    const svc = new ContextDocsService(container(), makeStore({ usedByCounts: async () => new Map([['docs/a.md', 2]]) }));
    const l = await svc.list(WS, REPO);
    expect(l.docs.map((d) => d.path)).toEqual(['docs/a.md', 'docs/b.md', 'specs/empty.md']);
    expect(l.docs[0]).toMatchObject({ folder: 'docs/', category: 'docs', size_bytes: 7, used_by_agents: 2 });
    expect(l.docs[2]).toMatchObject({ category: 'specs', tokens: 0 });
    expect(l.truncated).toBe(false);
    expect(l.clone_sha).toBe('abc123');
    expect(l.globs).toEqual(['**/{specs,docs,insights}/**/*.md']);
    expect(l.max_doc_tokens).toBe(4000);
    expect(l.max_run_tokens).toBe(12000);
    expect(l.total_tokens).toBe(l.docs.reduce((n, d) => n + d.tokens, 0));
  });

  it('uses stored globs instead of the default; a glob matching nothing is no error', async () => {
    const svc = new ContextDocsService(
      container(),
      makeStore({}, [{ key: 'context_docs_globs', value: ['notes/*.md', 'zzz/*.md'] }]),
    );
    expect((await svc.list(WS, REPO)).docs.map((d) => d.path)).toEqual(['notes/n.md']);
  });

  it('caps the list at 500 and flags truncated', async () => {
    await mkdir(join(clone, 'docs', 'many'));
    for (let i = 0; i < 505; i++) await writeFile(join(clone, 'docs', 'many', `f${String(i).padStart(3, '0')}.md`), `d${i}`);
    const svc = new ContextDocsService(container(), makeStore());
    const l = await svc.list(WS, REPO);
    expect(l.docs).toHaveLength(500);
    expect(l.truncated).toBe(true);
    const paths = l.docs.map((d) => d.path);
    expect(paths).toEqual([...paths].sort());
  });

  it('second list does not re-read unchanged files; a changed file is re-read; 500 docs list fast', async () => {
    await mkdir(join(clone, 'docs', 'many'));
    for (let i = 0; i < 500; i++) await writeFile(join(clone, 'docs', 'many', `f${i}.md`), `d${i}`);
    const svc = new ContextDocsService(container(), makeStore());
    await svc.list(WS, REPO);
    const spy = vi.spyOn(contained, 'readContainedFile');
    const t0 = Date.now();
    await svc.list(WS, REPO);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(spy).not.toHaveBeenCalled();
    const p = join(clone, 'docs', 'a.md');
    await writeFile(p, '# alpha changed');
    const future = new Date(Date.now() + 5000);
    await utimes(p, future, future);
    await svc.list(WS, REPO);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('409 repo_not_ready without a clone or with a missing directory; 404 for an unknown repo', async () => {
    const svc = new ContextDocsService(container(), makeStore());
    repoRow.clonePath = null;
    await expect(svc.list(WS, REPO)).rejects.toMatchObject({ code: 'repo_not_ready', statusCode: 409 });
    repoRow.clonePath = join(base, 'nope');
    await expect(svc.content(WS, REPO, 'docs/a.md')).rejects.toMatchObject({ statusCode: 409 });
    await expect(svc.list(WS, 'other')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('content returns the text; a path outside the list is 404 document_not_found and is never read', async () => {
    const svc = new ContextDocsService(container(), makeStore());
    await svc.list(WS, REPO);
    const c = await svc.content(WS, REPO, 'docs/a.md');
    expect(c).toMatchObject({ path: 'docs/a.md', content: '# alpha' });
    const spy = vi.spyOn(contained, 'readContainedFile');
    for (const p of ['notes/n.md', '../secret.md', 'docs/link.md', 'docs/bad.md']) {
      await expect(svc.content(WS, REPO, p)).rejects.toMatchObject({ code: 'document_not_found', statusCode: 404 });
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('set*Docs validates owner, repo, clone and paths; saves the ordered list', async () => {
    const svc = new ContextDocsService(container(), makeStore());
    await expect(svc.setAgentDocs(WS, 'nope', REPO, [])).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.setSkillDocs(WS, 'nope', REPO, [])).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.setAgentDocs(WS, 'agent-1', 'nope', [])).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.setAgentDocs(WS, 'agent-1', REPO, ['notes/n.md'])).rejects.toMatchObject({
      statusCode: 422,
      details: { paths: ['notes/n.md'] },
    });
    const saved = await svc.setAgentDocs(WS, 'agent-1', REPO, ['docs/b.md', 'docs/a.md']);
    expect(saved.paths).toEqual(['docs/b.md', 'docs/a.md']);
    expect((await svc.setSkillDocs(WS, 'skill-1', REPO, ['docs/a.md'])).paths).toEqual(['docs/a.md']);
    repoRow.clonePath = null;
    await expect(svc.setAgentDocs(WS, 'agent-1', REPO, [])).rejects.toMatchObject({ code: 'repo_not_ready' });
    // get works without a clone and returns stored paths unchanged
    expect((await svc.getAgentDocs(WS, 'agent-1', REPO)).paths).toEqual(['docs/b.md', 'docs/a.md']);
  });

  describe('resolveForRun', () => {
    const input = (changed: string[] = []) => ({
      workspaceId: WS,
      repo: repoRow,
      agentId: 'agent-1',
      agentName: 'Agent',
      changedPaths: changed,
    });

    it('null trace and no lines when nothing is attached', async () => {
      const svc = new ContextDocsService(container(), makeStore());
      expect(await svc.resolveForRun(input())).toEqual({ bodies: [], trace: null, logLines: [] });
    });

    it('injects in order; missing, empty and changed-path lines; exact summary line; sha', async () => {
      const store = makeStore({
        listPaths: async () => ['docs/b.md', 'docs/gone.md', 'specs/empty.md'],
        inheritedForAgent: async () => [{ skillId: 's', skillName: 'Skill', paths: ['docs/a.md', 'docs/b.md'] }],
      });
      const svc = new ContextDocsService(container(), store);
      const r = await svc.resolveForRun(input(['docs/a.md']));
      expect(r.bodies).toEqual(['path: docs/b.md\n\nbravo', 'path: docs/a.md\n\n# alpha']);
      expect(r.trace!.clone_sha).toBe('abc123');
      expect(r.trace!.docs.map((d) => [d.path, d.status, d.source.kind])).toEqual([
        ['docs/b.md', 'injected', 'agent'],
        ['docs/gone.md', 'missing', 'agent'],
        ['specs/empty.md', 'empty', 'agent'],
        ['docs/a.md', 'injected', 'skill'],
      ]);
      expect(r.logLines).toContain('project context: PR modifies docs/a.md; injecting the clone version');
      expect(r.logLines).toContain('project context: docs/gone.md skipped (missing or unreadable)');
      expect(r.logLines.at(-1)).toBe('project context: 2 doc(s), ' + r.trace!.tokens + ' tokens; 2 skipped (missing/budget)');
      expect(r.logLines.join('\n')).not.toContain('bravo');
    });

    it('still injects an attached path that no longer matches the globs', async () => {
      const store = makeStore({ listPaths: async () => ['notes/n.md'] });
      const r = await new ContextDocsService(container(), store).resolveForRun(input());
      expect(r.bodies).toEqual(['path: notes/n.md\n\nnote']);
    });

    it('no clone: every document missing with an info line', async () => {
      repoRow.clonePath = null;
      const store = makeStore({ listPaths: async () => ['docs/a.md'] });
      const r = await new ContextDocsService(container(), store).resolveForRun(input());
      expect(r.bodies).toEqual([]);
      expect(r.trace!.docs[0]!.status).toBe('missing');
      expect(r.logLines[0]).toContain('no clone');
    });

    it('truncation and budget skip use the stored caps', async () => {
      await writeFile(join(clone, 'docs', 'long.md'), 'word '.repeat(4000));
      const store = makeStore(
        { listPaths: async () => ['docs/long.md', 'docs/a.md'] },
        [
          { key: 'context_docs_max_doc_tokens', value: 500 },
          { key: 'context_docs_max_run_tokens', value: 1000 },
        ],
      );
      const r = await new ContextDocsService(container(), store).resolveForRun(input());
      expect(r.trace!.docs[0]).toMatchObject({ status: 'truncated' });
      expect(r.trace!.docs[0]!.tokens).toBeLessThanOrEqual(500);
      expect(r.bodies[0]!.endsWith('[truncated]')).toBe(true);
      expect(r.trace!.tokens).toBeLessThanOrEqual(1000);
    });
  });
});
