import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { AppError, NotFoundError } from '../src/platform/errors.js';
import type { ContextDocsFacade } from '../src/modules/context-docs/types.js';

const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const UUID = '11111111-1111-4111-8111-111111111111';
const UUID2 = '22222222-2222-4222-8222-222222222222';

const calls: string[] = [];
const list = {
  repo_id: UUID,
  clone_sha: 'abc',
  synced_at: null,
  globs: ['**/{specs,docs,insights}/**/*.md'],
  max_doc_tokens: 4000,
  max_run_tokens: 12000,
  truncated: false,
  total_tokens: 0,
  docs: [],
};

/** Fake facade: behaviour is selected by the id. */
const fake: ContextDocsFacade = {
  list: async (_w, repoId) => {
    calls.push(`list:${repoId}`);
    if (repoId === UUID2) throw new NotFoundError('Repository not found');
    if (repoId === '33333333-3333-4333-8333-333333333333') throw new AppError('repo_not_ready', 'not cloned', 409);
    return list;
  },
  content: async (_w, _r, path) => {
    if (path === 'missing.md') throw new AppError('document_not_found', 'Document not found', 404);
    return { path, content: 'x', tokens: 1 };
  },
  getAgentDocs: async (_w, agentId, repoId) => ({ agent_id: agentId, repo_id: repoId, paths: [], inherited: [] }),
  setAgentDocs: async (_w, agentId, repoId, paths) => {
    calls.push(`setAgent:${paths.join(',')}`);
    return { agent_id: agentId, repo_id: repoId, paths, inherited: [] };
  },
  getSkillDocs: async (_w, skillId, repoId) => ({ skill_id: skillId, repo_id: repoId, paths: [] }),
  setSkillDocs: async (_w, skillId, repoId, paths) => ({ skill_id: skillId, repo_id: repoId, paths }),
  resolveForRun: async () => ({ bodies: [], trace: null, logLines: [] }),
};

describe('context-docs routes (fake facade, no DB)', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildApp({
      config,
      overrides: {
        contextDocs: fake,
        auth: {
          currentUser: async () => ({ id: UUID, email: 'a@b.c', name: 'a' }),
          currentWorkspace: async () => ({ id: UUID, name: 'w' }),
        } as never,
      },
    });
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET list: 200, 422 non-uuid, 404 and 409 envelopes', async () => {
    const ok = await app.inject({ method: 'GET', url: `/repos/${UUID}/context-docs` });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().max_run_tokens).toBe(12000);
    expect((await app.inject({ method: 'GET', url: '/repos/nope/context-docs' })).statusCode).toBe(422);
    const nf = await app.inject({ method: 'GET', url: `/repos/${UUID2}/context-docs` });
    expect(nf.statusCode).toBe(404);
    expect(nf.json().error.code).toBe('not_found');
    const nr = await app.inject({ method: 'GET', url: '/repos/33333333-3333-4333-8333-333333333333/context-docs' });
    expect(nr.statusCode).toBe(409);
    expect(nr.json().error.code).toBe('repo_not_ready');
  });

  it('GET content: needs path; unknown path is 404 document_not_found', async () => {
    expect((await app.inject({ method: 'GET', url: `/repos/${UUID}/context-docs/content` })).statusCode).toBe(422);
    const nf = await app.inject({ method: 'GET', url: `/repos/${UUID}/context-docs/content?path=missing.md` });
    expect(nf.statusCode).toBe(404);
    expect(nf.json().error.code).toBe('document_not_found');
    const ok = await app.inject({ method: 'GET', url: `/repos/${UUID}/context-docs/content?path=docs/a.md` });
    expect(ok.json()).toEqual({ path: 'docs/a.md', content: 'x', tokens: 1 });
  });

  it('agent and skill routes validate ids, repoId and body', async () => {
    const put = (url: string, payload: unknown) => app.inject({ method: 'PUT', url, payload: payload as object });
    expect((await put(`/agents/nope/context-docs?repoId=${UUID}`, { paths: [] })).statusCode).toBe(422);
    expect((await put(`/agents/${UUID}/context-docs?repoId=nope`, { paths: [] })).statusCode).toBe(422);
    expect((await put(`/agents/${UUID}/context-docs`, { paths: [] })).statusCode).toBe(422);
    const dup = await put(`/agents/${UUID}/context-docs?repoId=${UUID2}`, { paths: ['docs/a.md', 'docs/a.md'] });
    expect(dup.statusCode).toBe(422);
    expect(calls.some((c) => c.startsWith('setAgent'))).toBe(false);
    const ok = await put(`/agents/${UUID}/context-docs?repoId=${UUID2}`, { paths: ['docs/b.md', 'docs/a.md'] });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().paths).toEqual(['docs/b.md', 'docs/a.md']);
    expect((await put(`/skills/nope/context-docs?repoId=${UUID}`, { paths: [] })).statusCode).toBe(422);
    expect((await put(`/skills/${UUID}/context-docs?repoId=${UUID2}`, { paths: ['docs/a.md'] })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/agents/${UUID}/context-docs?repoId=${UUID2}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/skills/${UUID}/context-docs?repoId=${UUID2}` })).statusCode).toBe(200);
  });

  it('PUT /settings rejects invalid globs, bad caps and a single cap key with 422 before the handler', async () => {
    const put = (payload: unknown) => app.inject({ method: 'PUT', url: '/settings', payload: payload as object });
    for (const bad of [
      { context_docs_globs: [] },
      { context_docs_globs: ['docs/**/*.txt'] },
      { context_docs_globs: ['../docs/*.md'] },
      { context_docs_globs: ['/abs/*.md'] },
      { context_docs_globs: ['a\\b.md'] },
      { context_docs_globs: Array.from({ length: 11 }, (_, i) => `d${i}/*.md`) },
      { context_docs_max_doc_tokens: 4000 },
      { context_docs_max_run_tokens: 12000 },
      { context_docs_max_doc_tokens: 499, context_docs_max_run_tokens: 12000 },
      { context_docs_max_doc_tokens: 5000, context_docs_max_run_tokens: 4000 },
    ]) {
      expect((await put(bad)).statusCode, JSON.stringify(bad)).toBe(422);
    }
  });
});
