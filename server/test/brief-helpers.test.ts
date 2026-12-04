import { describe, it, expect } from 'vitest';
import type { BlastRadius, PrIntentRecord } from '@devdigest/shared';
import {
  buildBriefInputs,
  buildBriefMessages,
  capText,
  finalizeBrief,
  isBriefStale,
  newSideRanges,
  type BriefExtraction,
  type RawBriefInputs,
} from '../src/modules/brief/helpers.js';
import {
  MAX_DESCRIPTION_CHARS,
  MAX_DIFF_FILES,
  MAX_SPECS_TOTAL_CHARS,
  MAX_SPEC_DOC_CHARS,
  MAX_TITLE_CHARS,
  MAX_USER_MESSAGE_CHARS,
  TRUNCATED_MARKER,
} from '../src/modules/brief/constants.js';
import { INJECTION_GUARD } from '../src/platform/prompt.js';

const intent = (over: Partial<PrIntentRecord> = {}): PrIntentRecord => ({
  pr_id: 'p',
  intent: 'Add rate limiting',
  in_scope: ['limiter'],
  out_of_scope: [],
  confidence: 'stated',
  acceptance_criteria: [],
  risks: [],
  sources: [],
  head_sha: 'a',
  stale: false,
  provider: null,
  model: null,
  tokens_in: null,
  tokens_out: null,
  cost_usd: null,
  computed_at: '2026-12-04T00:00:00Z',
  ...over,
});

const blast = (over: Partial<BlastRadius> = {}): BlastRadius => ({
  changed_symbols: [{ name: 'f', file: 'src/a.ts', kind: 'function' }],
  downstream: [{ symbol: 'f', callers: [{ name: 'g', file: 'src/caller.ts', line: 3 }], endpoints_affected: [], crons_affected: [] }],
  summary: 'one symbol, one caller',
  ...over,
});

const raw = (over: Partial<RawBriefInputs> = {}): RawBriefInputs => ({
  title: 'Title',
  description: 'Body',
  linkedIssue: { title: 'Issue', body: 'Issue body' },
  githubOk: true,
  intent: intent(),
  blast: blast(),
  files: [{ path: 'src/a.ts', role: 'core', additions: 2, deletions: 1, status: 'modified' }],
  specs: [{ path: 'docs/spec.md', text: 'Spec text' }],
  cloneOk: true,
  ...over,
});

describe('capText', () => {
  it('keeps short text and marks a cut one within the cap', () => {
    expect(capText('abc', 10)).toEqual({ text: 'abc', truncated: false });
    const r = capText('x'.repeat(100), 40);
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(40);
    expect(r.text.endsWith(TRUNCATED_MARKER)).toBe(true);
  });
});

describe('buildBriefInputs', () => {
  it('records nothing missing for a complete input', () => {
    expect(buildBriefInputs(raw()).missing).toEqual([]);
  });

  it('caps title, description and records them truncated', () => {
    const { blocks, missing } = buildBriefInputs(
      raw({ title: 't'.repeat(MAX_TITLE_CHARS + 50), description: 'd'.repeat(MAX_DESCRIPTION_CHARS + 50) }),
    );
    expect(blocks.title.length).toBeLessThanOrEqual(MAX_TITLE_CHARS);
    expect(blocks.description!.length).toBeLessThanOrEqual(MAX_DESCRIPTION_CHARS);
    expect(blocks.title.endsWith(TRUNCATED_MARKER)).toBe(true);
    expect(missing).toEqual(
      expect.arrayContaining([
        { input: 'title', status: 'truncated', reason: null },
        { input: 'description', status: 'truncated', reason: null },
      ]),
    );
  });

  it('records missing description, issue, intent, blast, specs and clone', () => {
    const { missing } = buildBriefInputs(
      raw({ description: ' ', linkedIssue: null, githubOk: false, intent: null, blast: null, specs: [], cloneOk: false }),
    );
    expect(missing).toEqual(
      expect.arrayContaining([
        { input: 'description', status: 'missing', reason: null },
        { input: 'linked_issue', status: 'missing', reason: 'github_unavailable' },
        { input: 'intent', status: 'missing', reason: null },
        { input: 'blast', status: 'missing', reason: null },
        { input: 'specs', status: 'missing', reason: null },
        { input: 'clone', status: 'missing', reason: null },
      ]),
    );
  });

  it('records an outdated intent and a degraded blast radius with its reason', () => {
    const { missing, blocks } = buildBriefInputs(
      raw({ intent: intent({ stale: true }), blast: blast({ degraded: true, reason: 'index_partial' }) }),
    );
    expect(missing).toEqual(
      expect.arrayContaining([
        { input: 'intent', status: 'outdated', reason: null },
        { input: 'blast', status: 'degraded', reason: 'index_partial' },
      ]),
    );
    expect(blocks.intent).toContain('Add rate limiting');
    expect(blocks.blast).toContain('src/caller.ts');
  });

  it('limits diff stats to 150 files and 6000 characters', () => {
    const files = Array.from({ length: 200 }, (_, i) => ({
      path: `src/f${i}.ts`,
      role: 'core' as const,
      additions: 1,
      deletions: 0,
      status: 'modified',
    }));
    const { blocks, missing } = buildBriefInputs(raw({ files }));
    expect(blocks.diffStats.split('\n').length).toBe(MAX_DIFF_FILES);
    expect(blocks.diffStats.length).toBeLessThanOrEqual(6000);
    expect(missing).toContainEqual({ input: 'diff_stats', status: 'truncated', reason: null });
    expect(blocks.diffStats.split('\n')[0]).toBe('src/f0.ts · core · +1 −0 · modified');
  });

  it('caps each spec at 4000 and all specs at 8000, naming the cut documents', () => {
    const big = 's'.repeat(10_000);
    const { blocks, missing } = buildBriefInputs(
      raw({ specs: [1, 2, 3].map((i) => ({ path: `docs/${i}.md`, text: big })) }),
    );
    expect(blocks.specs.every((s) => s.text.length <= MAX_SPEC_DOC_CHARS)).toBe(true);
    expect(blocks.specs.reduce((n, s) => n + s.text.length, 0)).toBeLessThanOrEqual(MAX_SPECS_TOTAL_CHARS);
    expect(blocks.specs).toHaveLength(2);
    expect(missing).toContainEqual({ input: 'specs', status: 'truncated', reason: 'docs/3.md' });
  });

  it('caps the linked issue at 3000 characters', () => {
    const { blocks } = buildBriefInputs(raw({ linkedIssue: { title: 'T', body: 'b'.repeat(5000) } }));
    expect(blocks.issue!.length).toBeLessThanOrEqual(3000);
  });
});

describe('buildBriefMessages', () => {
  it('puts the guard in the system message and wraps every input in an untrusted block', () => {
    const { blocks } = buildBriefInputs(raw());
    const { messages } = buildBriefMessages('TEMPLATE', blocks);
    expect(messages[0]!.role).toBe('system');
    expect(messages[0]!.content).toContain('TEMPLATE');
    expect(messages[0]!.content).toContain(INJECTION_GUARD);
    const user = messages[1]!.content;
    for (const label of ['pr-title', 'pr-description', 'linked-issue', 'pr-intent', 'blast-radius', 'diff-stats', 'spec-0']) {
      expect(user).toContain(`<untrusted source="${label}">`);
    }
    // Paths and text only appear inside blocks.
    const outside = user.replace(/<untrusted[\s\S]*?<\/untrusted>/g, '');
    expect(outside).not.toContain('src/a.ts');
    expect(outside).not.toContain('Spec text');
  });

  it('keeps the message at or below 30000 characters with every input at its cap', () => {
    const files = Array.from({ length: 150 }, (_, i) => ({
      path: `src/${'p'.repeat(60)}${i}.ts`,
      role: 'core' as const,
      additions: 1,
      deletions: 1,
      status: 'modified',
    }));
    const big = 'x'.repeat(9000);
    const { blocks } = buildBriefInputs(
      raw({
        title: big,
        description: big,
        linkedIssue: { title: 'T', body: big },
        intent: intent({ intent: big }),
        files,
        specs: [1, 2].map((i) => ({ path: `docs/${i}.md`, text: big })),
      }),
    );
    const { messages, userChars } = buildBriefMessages('T', blocks);
    expect(userChars).toBeLessThanOrEqual(MAX_USER_MESSAGE_CHARS);
    expect(messages[1]!.content.length).toBe(userChars);
  });

  it('records a dropped spec when the total is exceeded', () => {
    const { blocks } = buildBriefInputs(raw());
    blocks.description = 'd'.repeat(29_000);
    blocks.specs = [{ path: 'docs/last.md', text: 'x'.repeat(4000) }];
    const { userChars, truncated, blocks: sent } = buildBriefMessages('T', blocks);
    expect(userChars).toBeLessThanOrEqual(MAX_USER_MESSAGE_CHARS);
    expect(sent.specs).toHaveLength(0);
    expect(truncated).toContainEqual({ input: 'specs', status: 'truncated', reason: 'docs/last.md' });
  });
});

describe('isBriefStale', () => {
  it('is stale exactly when the head SHA differs', () => {
    expect(isBriefStale({ head_sha: 'a' }, 'a')).toBe(false);
    expect(isBriefStale({ head_sha: 'a' }, 'b')).toBe(true);
  });
});

describe('newSideRanges', () => {
  const patch = '@@ -1,3 +1,4 @@\n a\n+b\n c\n d\n@@ -20,2 +21,3 @@\n e\n-f\n+g\n+h';
  it('returns hunk new-side ranges and the first added line', () => {
    expect(newSideRanges(patch)).toEqual({ ranges: [[1, 4], [21, 23]], firstChanged: 2 });
  });
  it('handles empty, null and pure-deletion patches', () => {
    expect(newSideRanges(null)).toEqual({ ranges: [], firstChanged: null });
    expect(newSideRanges('@@ -1,2 +0,0 @@\n-a\n-b')).toEqual({ ranges: [], firstChanged: null });
  });
});

describe('finalizeBrief', () => {
  const patch = '@@ -10,3 +10,4 @@\n a\n+b\n c\n d';
  const ctx = {
    diffFiles: new Map<string, string | null>([
      ['src/a.ts', patch],
      ['src/gone.ts', null],
      ['src/R.ts', patch],
    ]),
    blastFiles: new Set(['src/caller.ts']),
  };
  const risk = (over: Partial<BriefExtraction['risks'][number]> = {}) => ({
    kind: 'k',
    title: 'T',
    explanation: 'E',
    severity: 'low' as const,
    file_refs: ['src/a.ts'],
    ...over,
  });
  const run = (e: Partial<BriefExtraction>) =>
    finalizeBrief({ summary: 's', risks: [], review_focus: [], ...e }, ctx);

  it('accepts diff and blast paths, strips one leading ./, rejects wrong case and old rename paths', () => {
    const out = run({
      risks: [
        risk({ file_refs: ['./src/a.ts', 'src/A.ts', 'src/old-name.ts', './src/caller.ts', '././src/a.ts'] }),
      ],
    });
    expect(out.risks.risks[0]!.file_refs).toEqual(['src/a.ts', 'src/caller.ts']);
  });

  it('drops a risk with no valid file left', () => {
    expect(run({ risks: [risk({ file_refs: ['nope.ts'] })] }).risks.risks).toEqual([]);
  });

  it('orders risks high, medium, low (stable) and keeps at most 8', () => {
    const risks = [
      risk({ title: 'l1' }),
      risk({ title: 'h1', severity: 'high' }),
      risk({ title: 'm1', severity: 'medium' }),
      risk({ title: 'h2', severity: 'high' }),
      ...Array.from({ length: 8 }, (_, i) => risk({ title: `x${i}` })),
    ];
    const out = run({ risks }).risks.risks;
    expect(out).toHaveLength(8);
    expect(out.slice(0, 3).map((r) => r.title)).toEqual(['h1', 'h2', 'm1']);
    expect(out[3]!.title).toBe('l1');
  });

  it('drops focus items with an invalid file', () => {
    expect(run({ review_focus: [{ file: 'x.ts', line: 1, reason: 'r' }] }).review_focus).toEqual([]);
  });

  it('keeps a line inside a hunk and snaps one outside to the first changed line', () => {
    const out = run({
      review_focus: [
        { file: 'src/a.ts', line: 12, reason: 'in' },
        { file: 'src/R.ts', line: 500, reason: 'out' },
        { file: 'src/R.ts', line: 0, reason: 'zero' },
      ],
    }).review_focus;
    expect(out).toEqual([
      { file: 'src/a.ts', line: 12, reason: 'in' },
      // 500 and 0 both snap to line 11 (the first added line); the duplicate is dropped
      { file: 'src/R.ts', line: 11, reason: 'out' },
    ]);
  });

  it('sets the line to 1 for a file with no patch and for a blast-only file below 1', () => {
    const out = run({
      review_focus: [
        { file: 'src/gone.ts', line: 40, reason: 'deleted' },
        { file: 'src/caller.ts', line: -3, reason: 'blast' },
        { file: './src/caller.ts', line: 8, reason: 'blast ok' },
      ],
    }).review_focus;
    expect(out).toEqual([
      { file: 'src/gone.ts', line: 1, reason: 'deleted' },
      { file: 'src/caller.ts', line: 1, reason: 'blast' },
      { file: 'src/caller.ts', line: 8, reason: 'blast ok' },
    ]);
  });

  it('dedupes by file and line and keeps at most 10 in model order', () => {
    const review_focus = Array.from({ length: 14 }, (_, i) => ({ file: 'src/caller.ts', line: i + 1, reason: `r${i}` }));
    review_focus.splice(1, 0, { file: 'src/caller.ts', line: 1, reason: 'dup' });
    const out = run({ review_focus }).review_focus;
    expect(out).toHaveLength(10);
    expect(out[0]!.reason).toBe('r0');
    expect(out.map((f) => f.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('clips summary, titles, explanations and reasons', () => {
    const out = run({
      summary: 's'.repeat(900),
      risks: [risk({ title: 't'.repeat(200), explanation: 'e'.repeat(700) })],
      review_focus: [{ file: 'src/caller.ts', line: 1, reason: 'r'.repeat(400) }],
    });
    expect(out.summary).toHaveLength(600);
    expect(out.risks.risks[0]!.title).toHaveLength(120);
    expect(out.risks.risks[0]!.explanation).toHaveLength(500);
    expect(out.review_focus[0]!.reason).toHaveLength(300);
  });

  it('stores empty lists when everything is dropped', () => {
    const out = run({ risks: [risk({ file_refs: ['x'] })], review_focus: [{ file: 'x', line: 1, reason: 'r' }] });
    expect(out.risks.risks).toEqual([]);
    expect(out.review_focus).toEqual([]);
  });
});
