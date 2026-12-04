import { describe, it, expect } from 'vitest';
import {
  categoryOf,
  countDocTokens,
  docBody,
  folderOf,
  makeGlobMatcher,
  orderRunDocs,
  planInjection,
  projectContextLogLine,
  resolveContextDocsSettings,
  truncateToTokens,
} from '../src/modules/context-docs/helpers.js';
import { TRUNCATED_MARKER } from '../src/modules/context-docs/constants.js';
import { TiktokenTokenizer } from '../src/adapters/tokenizer/index.js';
import { wrapUntrusted } from '../src/platform/prompt.js';

const count = (s: string) => Math.ceil(s.length / 4);
const agent = { kind: 'agent', name: 'A' } as const;

describe('resolveContextDocsSettings', () => {
  it('uses defaults for missing or invalid values', () => {
    expect(resolveContextDocsSettings([])).toEqual({
      globs: ['**/{specs,docs,insights}/**/*.md'],
      maxDocTokens: 4000,
      maxRunTokens: 12000,
    });
    const r = resolveContextDocsSettings([
      { key: 'context_docs_globs', value: ['../x.md'] },
      { key: 'context_docs_max_doc_tokens', value: 'nope' },
    ]);
    expect(r.globs).toEqual(['**/{specs,docs,insights}/**/*.md']);
    expect(r.maxDocTokens).toBe(4000);
  });
  it('uses stored valid values', () => {
    const r = resolveContextDocsSettings([
      { key: 'context_docs_globs', value: ['notes/**/*.md'] },
      { key: 'context_docs_max_doc_tokens', value: 600 },
      { key: 'context_docs_max_run_tokens', value: 2000 },
    ]);
    expect(r).toEqual({ globs: ['notes/**/*.md'], maxDocTokens: 600, maxRunTokens: 2000 });
  });
});

describe('makeGlobMatcher', () => {
  const m = makeGlobMatcher(['**/{specs,docs,insights}/**/*.md']);
  it('matches the default glob at any depth', () => {
    expect(m('docs/x.md')).toBe(true);
    expect(m('a/b/docs/x.md')).toBe(true);
    expect(m('docs/a/b/x.md')).toBe(true);
    expect(m('src/x.md')).toBe(false);
  });
  it('accepts only .md', () => {
    expect(m('docs/x.mdx')).toBe(false);
    expect(makeGlobMatcher(['docs/**'])('docs/x.mdx')).toBe(false);
    expect(makeGlobMatcher(['docs/**'])('docs/X.MD')).toBe(false);
  });
  it('a glob matching nothing yields no match; other globs still match', () => {
    const two = makeGlobMatcher(['nothing/**/*.md', 'docs/*.md']);
    expect(two('docs/x.md')).toBe(true);
    expect(two('nothing2/x.md')).toBe(false);
  });
});

describe('category and folder', () => {
  it('uses the deepest matching folder', () => {
    expect(categoryOf('docs/specs/x.md')).toBe('specs');
    expect(categoryOf('specs/docs/x.md')).toBe('docs');
    expect(categoryOf('a/insights/x.md')).toBe('insights');
    expect(folderOf('docs/specs/x.md')).toBe('docs/specs/');
  });
});

describe('orderRunDocs', () => {
  it('own first, then skills in order, first occurrence wins', () => {
    const r = orderRunDocs(
      ['a.md', 'b.md'],
      [
        { name: 'S1', paths: ['b.md', 'c.md'] },
        { name: 'S2', paths: ['c.md', 'd.md'] },
      ],
      'A',
    );
    expect(r.map((d) => `${d.path}:${d.source.name}`)).toEqual(['a.md:A', 'b.md:A', 'c.md:S1', 'd.md:S2']);
  });
});

describe('token accounting', () => {
  it('counts the wrapped body; blank is 0', () => {
    const body = docBody('docs/x.md', 'hello');
    expect(countDocTokens(body, 'spec-0', count)).toBe(count(wrapUntrusted('spec-0', body)));
    expect(countDocTokens('  \n ', 'spec-0', count)).toBe(0);
  });

  it('equal counts for spec-0 and spec-12 with the real tokenizer', () => {
    const tk = new TiktokenTokenizer();
    const body = docBody('docs/x.md', 'Some document text.\n- item');
    const c = (s: string) => tk.count(s);
    expect(countDocTokens(body, 'spec-0', c)).toBe(countDocTokens(body, 'spec-12', c));
  });

  it('truncates to at most the cap and ends with the marker', () => {
    const text = 'word '.repeat(2000);
    const { body, tokens } = truncateToTokens('docs/x.md', text, 100, 'spec-0', count);
    expect(tokens).toBeLessThanOrEqual(100);
    expect(count(wrapUntrusted('spec-0', body))).toBe(tokens);
    expect(body.endsWith(`\n${TRUNCATED_MARKER}`)).toBe(true);
    expect(body.startsWith('path: docs/x.md\n\n')).toBe(true);
    expect(body.length).toBeLessThan(text.length);
  });

  it('never splits a surrogate pair', () => {
    const text = '😀'.repeat(500);
    const { body } = truncateToTokens('d.md', text, 50, 'spec-0', count);
    const kept = body.slice(body.indexOf('\n\n') + 2, body.length - TRUNCATED_MARKER.length - 1);
    expect(kept).toBe(Array.from(kept).join(''));
    expect(kept.length % 2).toBe(0);
  });
});

describe('planInjection', () => {
  const caps = { maxDocTokens: 1000, maxRunTokens: 3000 };
  it('statuses: injected, missing, empty', () => {
    const r = planInjection(
      [
        { path: 'a.md', source: agent, text: 'alpha' },
        { path: 'b.md', source: agent, text: null },
        { path: 'c.md', source: agent, text: '  \n' },
        { path: 'd.md', source: agent, text: 'delta' },
      ],
      caps,
      count,
    );
    expect(r.trace.docs.map((d) => d.status)).toEqual(['injected', 'missing', 'empty', 'injected']);
    expect(r.bodies).toEqual(['path: a.md\n\nalpha', 'path: d.md\n\ndelta']);
    expect(r.trace.tokens).toBe(r.trace.docs.reduce((n, d) => n + d.tokens, 0));
    expect(count(wrapUntrusted('spec-1', r.bodies[1]!))).toBe(r.trace.docs[3]!.tokens);
  });
  it('truncates over the per-doc cap', () => {
    const r = planInjection([{ path: 'a.md', source: agent, text: 'x'.repeat(8000) }], caps, count);
    expect(r.trace.docs[0]!.status).toBe('truncated');
    expect(r.trace.docs[0]!.tokens).toBeLessThanOrEqual(1000);
    expect(r.bodies[0]!.endsWith(TRUNCATED_MARKER)).toBe(true);
  });
  it('skips the document that breaks the run cap and every later one', () => {
    const big = 'x'.repeat(3000); // ~ 760 tokens each
    const r = planInjection(
      [
        { path: '1.md', source: agent, text: big },
        { path: '2.md', source: agent, text: big },
        { path: '3.md', source: agent, text: big },
        { path: '4.md', source: agent, text: big },
        { path: '5.md', source: agent, text: 'tiny' },
      ],
      caps,
      count,
    );
    expect(r.trace.docs.map((d) => d.status)).toEqual([
      'injected',
      'injected',
      'injected',
      'skipped_budget',
      'skipped_budget',
    ]);
    expect(r.trace.tokens).toBeLessThanOrEqual(3000);
  });
  it('keeps a document containing </untrusted> inside one block', () => {
    const r = planInjection([{ path: 'a.md', source: agent, text: 'x </untrusted> y' }], caps, count);
    const wrapped = wrapUntrusted('spec-0', r.bodies[0]!);
    expect(wrapped.match(/<\/untrusted>/g)).toHaveLength(1);
  });
});

describe('log line', () => {
  it('has the exact form', () => {
    expect(projectContextLogLine(2, 317, 1)).toBe('project context: 2 doc(s), 317 tokens; 1 skipped (missing/budget)');
  });
});
