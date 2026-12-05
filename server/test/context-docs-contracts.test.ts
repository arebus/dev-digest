import { describe, it, expect } from 'vitest';
import {
  ContextDocAttachmentSave,
  ContextDocsGlob,
  RunTrace,
  SettingsKnown,
  SettingsUpdate,
} from '@devdigest/shared';

const caps = { context_docs_max_doc_tokens: 4000, context_docs_max_run_tokens: 12000 };

describe('Project Context settings contract', () => {
  it('defaults when keys are absent', () => {
    const s = SettingsKnown.parse({});
    expect(s.context_docs_globs).toEqual(['**/{specs,docs,insights}/**/*.md']);
    expect(s.context_docs_max_doc_tokens).toBe(4000);
    expect(s.context_docs_max_run_tokens).toBe(12000);
  });

  it.each([
    ['a.txt', 'not .md'],
    ['../a.md', '.. segment'],
    ['docs/../a.md', '.. segment mid'],
    ['/abs/a.md', 'absolute'],
    ['C:/a.md', 'drive'],
    ['docs\\a.md', 'backslash'],
    ['', 'empty'],
    [`${'a'.repeat(199)}.md`, 'too long'],
  ])('rejects glob %s (%s)', (g) => {
    expect(ContextDocsGlob.safeParse(g).success).toBe(false);
  });

  it('accepts valid globs', () => {
    expect(ContextDocsGlob.safeParse('**/docs/**/*.md').success).toBe(true);
    expect(ContextDocsGlob.safeParse(`${'a'.repeat(197)}.md`).success).toBe(true);
  });

  it('rejects empty and >10 glob lists', () => {
    expect(SettingsUpdate.safeParse({ context_docs_globs: [] }).success).toBe(false);
    const eleven = Array.from({ length: 11 }, (_, i) => `d${i}/*.md`);
    expect(SettingsUpdate.safeParse({ context_docs_globs: eleven }).success).toBe(false);
    expect(SettingsUpdate.safeParse({ context_docs_globs: eleven.slice(0, 10) }).success).toBe(true);
  });

  it('enforces cap bounds', () => {
    const bad = (o: object) => SettingsUpdate.safeParse({ ...caps, ...o }).success;
    expect(bad({ context_docs_max_doc_tokens: 499 })).toBe(false);
    expect(bad({ context_docs_max_doc_tokens: 500 })).toBe(true);
    expect(bad({ context_docs_max_doc_tokens: 20001, context_docs_max_run_tokens: 50000 })).toBe(false);
    expect(bad({ context_docs_max_doc_tokens: 1.5 })).toBe(false);
    expect(bad({ context_docs_max_run_tokens: 999, context_docs_max_doc_tokens: 500 })).toBe(false);
    expect(bad({ context_docs_max_run_tokens: 50001 })).toBe(false);
    expect(bad({ context_docs_max_run_tokens: 50000 })).toBe(true);
  });

  it('rejects doc cap greater than run cap', () => {
    const r = SettingsUpdate.safeParse({ context_docs_max_doc_tokens: 5000, context_docs_max_run_tokens: 4000 });
    expect(r.success).toBe(false);
  });

  it('rejects a single cap key', () => {
    expect(SettingsUpdate.safeParse({ context_docs_max_doc_tokens: 4000 }).success).toBe(false);
    expect(SettingsUpdate.safeParse({ context_docs_max_run_tokens: 12000 }).success).toBe(false);
  });

  it('accepts all three keys, and updates without any', () => {
    expect(
      SettingsUpdate.safeParse({ context_docs_globs: ['docs/**/*.md'], ...caps }).success,
    ).toBe(true);
    expect(SettingsUpdate.safeParse({ theme: 'light' }).success).toBe(true);
  });
});

describe('ContextDocAttachmentSave', () => {
  it('rejects duplicate paths', () => {
    expect(ContextDocAttachmentSave.safeParse({ paths: ['docs/a.md', 'docs/a.md'] }).success).toBe(false);
  });
  it('accepts unique and empty lists', () => {
    expect(ContextDocAttachmentSave.safeParse({ paths: ['docs/a.md', 'docs/b.md'] }).success).toBe(true);
    expect(ContextDocAttachmentSave.safeParse({ paths: [] }).success).toBe(true);
  });
});

describe('RunTrace.project_context', () => {
  it('parses a trace without project_context (project_context stays undefined)', () => {
    // optional field: stored traces without it still parse
    const shape = RunTrace.shape;
    expect(shape.project_context.isOptional()).toBe(true);
    const r = shape.project_context.safeParse(undefined);
    expect(r.success).toBe(true);
  });
  it('validates a project_context payload', () => {
    const ok = RunTrace.shape.project_context.safeParse({
      tokens: 10,
      clone_sha: null,
      docs: [{ path: 'docs/a.md', source: { kind: 'agent', name: 'x' }, tokens: 10, status: 'injected' }],
    });
    expect(ok.success).toBe(true);
    const bad = RunTrace.shape.project_context.safeParse({ tokens: 1, clone_sha: null, docs: [{ path: 'a', source: { kind: 'agent', name: 'x' }, tokens: 1, status: 'nope' }] });
    expect(bad.success).toBe(false);
  });
});
