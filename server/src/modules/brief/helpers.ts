import { z } from 'zod';
import type {
  BlastRadius,
  BriefMissingInput,
  ChatMessage,
  PrBrief,
  PrIntentRecord,
  RiskSeverity,
  SmartDiffRole,
} from '@devdigest/shared';
import { RiskSeverity as RiskSeveritySchema } from '@devdigest/shared';
import {
  INJECTION_GUARD,
  describeSection,
  wrapUntrusted,
  type CountTokens,
  type PromptSectionMeta,
} from '../../platform/prompt.js';
import {
  MAX_BLAST_CHARS,
  MAX_BLAST_FILES,
  MAX_DESCRIPTION_CHARS,
  MAX_DIFF_FILES,
  MAX_DIFF_STATS_CHARS,
  MAX_FOCUS,
  MAX_INTENT_CHARS,
  MAX_ISSUE_CHARS,
  MAX_REASON_CHARS,
  MAX_RISKS,
  MAX_RISK_EXPLANATION_CHARS,
  MAX_RISK_TITLE_CHARS,
  MAX_SPECS_TOTAL_CHARS,
  MAX_SPEC_DOC_CHARS,
  MAX_SUMMARY_CHARS,
  MAX_TITLE_CHARS,
  MAX_USER_MESSAGE_CHARS,
  TRUNCATED_MARKER,
} from './constants.js';

/** What the model returns. Local to the module, not a wire contract. Limits are applied in code. */
export const BriefExtraction = z.object({
  summary: z.string(),
  risks: z.array(
    z.object({
      kind: z.string(),
      title: z.string(),
      explanation: z.string(),
      severity: RiskSeveritySchema,
      file_refs: z.array(z.string()),
    }),
  ),
  review_focus: z.array(z.object({ file: z.string(), line: z.number().int(), reason: z.string() })),
});
export type BriefExtraction = z.infer<typeof BriefExtraction>;

// ---- Text caps ----

/** `text` cut to at most `max` characters; a cut text ends with the truncation marker. */
export function capText(text: string, max: number): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false };
  const keep = Math.max(0, max - TRUNCATED_MARKER.length - 1);
  return { text: `${text.slice(0, keep)}\n${TRUNCATED_MARKER}`, truncated: true };
}

function clip(text: string, max: number): string {
  const t = text.trim();
  return t.length <= max ? t : t.slice(0, max).trimEnd();
}

// ---- Model input ----

export interface RawBriefInputs {
  title: string;
  description: string | null;
  /** Null: no linked issue (or GitHub could not be read, see `githubOk`). */
  linkedIssue: { title: string; body: string | null } | null;
  githubOk: boolean;
  /** Stored intent; null = none stored. */
  intent: PrIntentRecord | null;
  /** Null = the blast radius could not be computed. */
  blast: BlastRadius | null;
  files: { path: string; role: SmartDiffRole; additions: number; deletions: number; status: string }[];
  specs: { path: string; text: string | null }[];
  cloneOk: boolean;
}

/** Capped, ready-to-wrap texts of every input. */
export interface BriefBlocks {
  title: string;
  description: string | null;
  issue: string | null;
  intent: string | null;
  blast: string | null;
  diffStats: string;
  specs: { path: string; text: string }[];
}

export function renderIntentText(intent: PrIntentRecord): string {
  const list = (head: string, items: string[]) =>
    items.length > 0 ? `${head}:\n${items.map((i) => `- ${i}`).join('\n')}` : '';
  return [
    `Intent: ${intent.intent}`,
    list('In scope', intent.in_scope),
    list('Out of scope', intent.out_of_scope),
    list('Acceptance criteria', intent.acceptance_criteria),
    list(
      'Risks',
      intent.risks.map((r) => `${r.title} (${r.severity}): ${r.explanation}`),
    ),
    `Confidence: ${intent.confidence}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Summary plus the unique files of the changed symbols and of at most 50 caller files. */
export function renderBlastText(blast: BlastRadius): string {
  const changed = [...new Set(blast.changed_symbols.map((s) => s.file))];
  const callers = [...new Set(blast.downstream.flatMap((d) => d.callers.map((c) => c.file)))].slice(
    0,
    MAX_BLAST_FILES,
  );
  return [
    blast.summary,
    changed.length > 0 ? `Files of changed symbols:\n${changed.join('\n')}` : '',
    callers.length > 0 ? `Caller files:\n${callers.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Every file of the blast map (changed symbols and callers), for path validation. */
export function blastFileSet(blast: BlastRadius | null): Set<string> {
  const out = new Set<string>();
  if (!blast) return out;
  for (const s of blast.changed_symbols) out.add(s.file);
  for (const d of blast.downstream) for (const c of d.callers) out.add(c.file);
  return out;
}

export function buildBriefInputs(raw: RawBriefInputs): { blocks: BriefBlocks; missing: BriefMissingInput[] } {
  const missing: BriefMissingInput[] = [];
  const note = (input: BriefMissingInput['input'], status: BriefMissingInput['status'], reason: string | null = null) =>
    missing.push({ input, status, reason });
  const cap = (input: BriefMissingInput['input'], text: string, max: number, reason: string | null = null) => {
    const r = capText(text, max);
    if (r.truncated) note(input, 'truncated', reason);
    return r.text;
  };

  const title = cap('title', raw.title.trim(), MAX_TITLE_CHARS);

  const descText = (raw.description ?? '').trim();
  let description: string | null = null;
  if (descText === '') note('description', 'missing');
  else description = cap('description', descText, MAX_DESCRIPTION_CHARS);

  let issue: string | null = null;
  if (!raw.linkedIssue) note('linked_issue', 'missing', raw.githubOk ? null : 'github_unavailable');
  else {
    const body = (raw.linkedIssue.body ?? '').trim();
    issue = cap('linked_issue', `${raw.linkedIssue.title.trim()}\n\n${body}`.trim(), MAX_ISSUE_CHARS);
  }

  let intent: string | null = null;
  if (!raw.intent) note('intent', 'missing');
  else {
    if (raw.intent.stale) note('intent', 'outdated');
    intent = cap('intent', renderIntentText(raw.intent), MAX_INTENT_CHARS);
  }

  let blast: string | null = null;
  if (!raw.blast) note('blast', 'missing');
  else {
    if (raw.blast.degraded) note('blast', 'degraded', raw.blast.reason ?? null);
    blast = cap('blast', renderBlastText(raw.blast), MAX_BLAST_CHARS);
  }

  const shown = raw.files.slice(0, MAX_DIFF_FILES);
  const rows = shown.map((f) => `${f.path} · ${f.role} · +${f.additions} −${f.deletions} · ${f.status}`);
  const stats = capText(rows.join('\n'), MAX_DIFF_STATS_CHARS);
  if (raw.files.length > MAX_DIFF_FILES || stats.truncated) note('diff_stats', 'truncated');
  const diffStats = stats.text;

  if (!raw.cloneOk) note('clone', 'missing');
  const specs: BriefBlocks['specs'] = [];
  let budget = MAX_SPECS_TOTAL_CHARS;
  for (const doc of raw.specs) {
    const text = (doc.text ?? '').trim();
    if (text === '') continue;
    if (budget <= 0) {
      note('specs', 'truncated', doc.path);
      continue;
    }
    const r = capText(text, Math.min(MAX_SPEC_DOC_CHARS, budget));
    if (r.truncated) note('specs', 'truncated', doc.path);
    budget -= r.text.length;
    specs.push({ path: doc.path, text: r.text });
  }
  if (specs.length === 0) note('specs', 'missing');

  return { blocks: { title, description, issue, intent, blast, diffStats, specs }, missing };
}

interface RenderedSection {
  name: PromptSectionMeta['name'];
  source: PromptSectionMeta['source'];
  block: string;
}

function renderSections(blocks: BriefBlocks): RenderedSection[] {
  const out: RenderedSection[] = [];
  const add = (
    name: RenderedSection['name'],
    source: RenderedSection['source'],
    heading: string,
    label: string,
    text: string,
  ) => out.push({ name, source, block: `## ${heading}\n${wrapUntrusted(label, text)}` });
  add('pr_title', 'pull.title+branch', 'PR title', 'pr-title', blocks.title);
  if (blocks.description !== null) add('pr_description', 'pull.body', 'PR description', 'pr-description', blocks.description);
  if (blocks.issue !== null) add('issue', 'github.issue', 'Linked issue', 'linked-issue', blocks.issue);
  if (blocks.intent !== null) add('intent', 'intent_layer', 'Derived intent', 'pr-intent', blocks.intent);
  if (blocks.blast !== null) add('callers', 'repo_intel.callers', 'Blast radius', 'blast-radius', blocks.blast);
  add('changed_files', 'pull.files', 'Changed files (path · role · additions deletions · status)', 'diff-stats', blocks.diffStats);
  blocks.specs.forEach((s, i) =>
    add('spec', 'project_context', `Attached spec ${i + 1}`, `spec-${i}`, `${s.path}\n\n${s.text}`),
  );
  return out;
}

function renderUser(blocks: BriefBlocks): string {
  return renderSections(blocks)
    .map((s) => s.block)
    .join('\n\n');
}

/**
 * System message (template + injection guard) and user message. Every input text and
 * path sits inside an untrusted block. Over 30,000 characters: drop the last spec
 * documents first, then cut the diff-stats tail; each cut is returned as `truncated`.
 * Patches are not a parameter: no diff text can reach the model from here.
 */
export function buildBriefMessages(
  template: string,
  input: BriefBlocks,
): { messages: ChatMessage[]; userChars: number; truncated: BriefMissingInput[]; blocks: BriefBlocks } {
  const truncated: BriefMissingInput[] = [];
  const blocks: BriefBlocks = { ...input, specs: [...input.specs] };
  let user = renderUser(blocks);
  while (user.length > MAX_USER_MESSAGE_CHARS && blocks.specs.length > 0) {
    const dropped = blocks.specs.pop()!;
    truncated.push({ input: 'specs', status: 'truncated', reason: dropped.path });
    user = renderUser(blocks);
  }
  if (user.length > MAX_USER_MESSAGE_CHARS && blocks.diffStats.length > 0) {
    const excess = user.length - MAX_USER_MESSAGE_CHARS;
    blocks.diffStats = capText(blocks.diffStats, Math.max(0, blocks.diffStats.length - excess)).text;
    truncated.push({ input: 'diff_stats', status: 'truncated', reason: null });
    user = renderUser(blocks);
  }
  if (user.length > MAX_USER_MESSAGE_CHARS) user = user.slice(0, MAX_USER_MESSAGE_CHARS);
  return {
    messages: [
      { role: 'system', content: `${template}\n\n${INJECTION_GUARD}` },
      { role: 'user', content: user },
    ],
    userChars: user.length,
    truncated,
    blocks,
  };
}

/** Content-free description of the prompt sections, for `PromptLog`. */
export function describeBriefSections(
  template: string,
  blocks: BriefBlocks,
  countTokens?: CountTokens,
): PromptSectionMeta[] {
  const opts = countTokens ? { countTokens } : {};
  return [
    // No brief source in reviewer-core's closed union: reuse the closest trusted one.
    describeSection('system', 'prompts.intent+engine.injection_guard', 'trusted', `${template}\n\n${INJECTION_GUARD}`, opts),
    ...renderSections(blocks).map((s) => describeSection(s.name, s.source, 'untrusted', s.block, opts)),
  ];
}

// ---- Staleness ----

export function isBriefStale(brief: Pick<PrBrief, 'head_sha'>, currentHeadSha: string): boolean {
  return brief.head_sha !== currentHeadSha;
}

// ---- Line validation (patches are read only after the model call) ----

/** New-side line ranges of the hunks of a patch and its first added line. */
export function newSideRanges(patch: string | null | undefined): {
  ranges: [number, number][];
  firstChanged: number | null;
} {
  const ranges: [number, number][] = [];
  let firstChanged: number | null = null;
  if (!patch) return { ranges, firstChanged };
  let next = 0;
  let inHunk = false;
  for (const line of patch.split('\n')) {
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (h) {
      const start = Number(h[1]);
      const count = h[2] === undefined ? 1 : Number(h[2]);
      if (count > 0) ranges.push([start, start + count - 1]);
      next = start;
      inHunk = true;
      continue;
    }
    if (!inHunk || line.startsWith('\\')) continue;
    if (line.startsWith('+')) {
      firstChanged ??= next;
      next++;
    } else if (line.startsWith('-')) {
      // old side only
    } else {
      next++;
    }
  }
  return { ranges, firstChanged };
}

const SEVERITY_ORDER: Record<RiskSeverity, number> = { high: 0, medium: 1, low: 2 };

function stripDotSlash(path: string): string {
  return path.startsWith('./') ? path.slice(2) : path;
}

export interface FinalizeContext {
  /** Path → patch of the PR's diff (null: deleted, binary or no patch). */
  diffFiles: Map<string, string | null>;
  blastFiles: Set<string>;
}

/** Ground the model's answer: valid paths only, snapped lines, ordered, capped and clipped. */
export function finalizeBrief(
  extraction: BriefExtraction,
  ctx: FinalizeContext,
): Pick<PrBrief, 'summary' | 'risks' | 'review_focus'> {
  const valid = (p: string) => ctx.diffFiles.has(p) || ctx.blastFiles.has(p);

  const risks = extraction.risks
    .map((r, index) => {
      const refs = [...new Set(r.file_refs.map(stripDotSlash).filter(valid))];
      return { index, risk: { ...r, file_refs: refs } };
    })
    .filter((x) => x.risk.file_refs.length > 0)
    .sort((a, b) => SEVERITY_ORDER[a.risk.severity] - SEVERITY_ORDER[b.risk.severity] || a.index - b.index)
    .slice(0, MAX_RISKS)
    .map(({ risk }) => ({
      ...risk,
      kind: clip(risk.kind, 40),
      title: clip(risk.title, MAX_RISK_TITLE_CHARS),
      explanation: clip(risk.explanation, MAX_RISK_EXPLANATION_CHARS),
    }));

  const seen = new Set<string>();
  const focus: PrBrief['review_focus'] = [];
  for (const item of extraction.review_focus) {
    const file = stripDotSlash(item.file);
    if (!valid(file)) continue;
    let line: number;
    if (ctx.diffFiles.has(file)) {
      const { ranges, firstChanged } = newSideRanges(ctx.diffFiles.get(file));
      if (ranges.length === 0) line = 1;
      else if (ranges.some(([s, e]) => item.line >= s && item.line <= e)) line = item.line;
      else line = firstChanged ?? ranges[0]![0];
    } else {
      line = item.line < 1 ? 1 : item.line;
    }
    const key = `${file}:${line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    focus.push({ file, line, reason: clip(item.reason, MAX_REASON_CHARS) });
    if (focus.length >= MAX_FOCUS) break;
  }

  return { summary: clip(extraction.summary, MAX_SUMMARY_CHARS), risks: { risks }, review_focus: focus };
}
