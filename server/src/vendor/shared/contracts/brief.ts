import { z } from 'zod';

/**
 * PR Brief building blocks: Intent, Blast radius, Risks, PR History,
 * Smart Diff. Composed into PrBrief.
 */

// ---- Intent ----
export const Intent = z.object({
  intent: z.string(),
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
});
export type Intent = z.infer<typeof Intent>;

/** How much the intent can be trusted. Computed by code from the sources read, never by the model. */
export const IntentConfidence = z.enum(['stated', 'partial', 'inferred']);
export type IntentConfidence = z.infer<typeof IntentConfidence>;

export const IntentRiskKind = z.enum([
  'security',
  'auth',
  'dependency',
  'performance',
  'data',
  'api',
  'config',
  'concurrency',
  'other',
]);
export type IntentRiskKind = z.infer<typeof IntentRiskKind>;

/** One input considered for the intent: a reference and what happened to it (never its content). */
export const IntentSource = z.object({
  kind: z.enum(['title', 'description', 'branch', 'commits', 'files', 'issue', 'spec', 'url']),
  ref: z.string(),
  /** Issues only: `target` = closed by the PR, `mention` = merely referenced. */
  role: z.enum(['target', 'mention']).nullable(),
  status: z.enum(['read', 'truncated', 'not_read', 'failed', 'skipped']),
  reason: z.string().nullable(),
  changed_in_pr: z.boolean(),
  /** Characters actually sent to the model. */
  chars: z.number().int(),
});
export type IntentSource = z.infer<typeof IntentSource>;

// ---- Blast radius ----
export const ChangedSymbol = z.object({
  name: z.string(),
  file: z.string(),
  kind: z.string(),
});
export type ChangedSymbol = z.infer<typeof ChangedSymbol>;

export const BlastCaller = z.object({
  name: z.string(),
  file: z.string(),
  line: z.number().int(),
  /** Of the caller's file. Optional so that stored `PrBrief` payloads still parse. */
  endpoints: z.array(z.string()).optional(),
  crons: z.array(z.string()).optional(),
});
export type BlastCaller = z.infer<typeof BlastCaller>;

export const DownstreamImpact = z.object({
  symbol: z.string(),
  callers: z.array(BlastCaller),
  endpoints_affected: z.array(z.string()),
  crons_affected: z.array(z.string()),
});
export type DownstreamImpact = z.infer<typeof DownstreamImpact>;

/** Why the map is best-effort (mirrors repo-intel's `DegradedReason`). */
export const BlastDegradedReason = z.enum([
  'flag_off',
  'index_failed',
  'index_partial',
  'repo_too_large',
  'no_data',
]);
export type BlastDegradedReason = z.infer<typeof BlastDegradedReason>;

export const BlastRadius = z.object({
  changed_symbols: z.array(ChangedSymbol),
  downstream: z.array(DownstreamImpact),
  summary: z.string(),
  // Optional so that stored `PrBrief` payloads still parse.
  degraded: z.boolean().optional(),
  reason: BlastDegradedReason.nullable().optional(),
});
export type BlastRadius = z.infer<typeof BlastRadius>;

// ---- Risks ----
export const RiskSeverity = z.enum(['high', 'medium', 'low']);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const Risk = z.object({
  kind: z.string(),
  title: z.string(),
  explanation: z.string(),
  severity: RiskSeverity,
  file_refs: z.array(z.string()),
});
export type Risk = z.infer<typeof Risk>;

export const Risks = z.object({
  risks: z.array(Risk),
});
export type Risks = z.infer<typeof Risks>;

// ---- PR History ----
export const PrHistoryItem = z.object({
  pr_number: z.number().int(),
  title: z.string(),
  merged_at: z.string(),
  author: z.string(),
  files_overlap: z.array(z.string()),
  notes: z.string(),
});
export type PrHistoryItem = z.infer<typeof PrHistoryItem>;

export const PrHistory = z.object({
  history: z.array(PrHistoryItem),
});
export type PrHistory = z.infer<typeof PrHistory>;

// ---- Smart Diff ----
export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
export type SmartDiffRole = z.infer<typeof SmartDiffRole>;

export const SmartDiffFile = z.object({
  path: z.string(),
  pseudocode_summary: z.string().nullish(),
  additions: z.number().int(),
  deletions: z.number().int(),
  finding_lines: z.array(z.number().int()),
});
export type SmartDiffFile = z.infer<typeof SmartDiffFile>;

export const SmartDiffGroup = z.object({
  role: SmartDiffRole,
  files: z.array(SmartDiffFile),
});
export type SmartDiffGroup = z.infer<typeof SmartDiffGroup>;

export const ProposedSplit = z.object({
  name: z.string(),
  files: z.array(z.string()),
});
export type ProposedSplit = z.infer<typeof ProposedSplit>;

export const SmartDiff = z.object({
  groups: z.array(SmartDiffGroup),
  split_suggestion: z.object({
    too_big: z.boolean(),
    total_lines: z.number().int(),
    proposed_splits: z.array(ProposedSplit),
  }),
});
export type SmartDiff = z.infer<typeof SmartDiff>;

// ---- Composed PR Brief (pr_brief.json) ----
export const ReviewFocusItem = z.object({
  file: z.string(),
  line: z.number().int().min(1),
  reason: z.string(),
});
export type ReviewFocusItem = z.infer<typeof ReviewFocusItem>;

/** An input the brief could not fully use. */
export const BriefInputKind = z.enum([
  'title',
  'description',
  'linked_issue',
  'intent',
  'blast',
  'diff_stats',
  'specs',
  'clone',
]);
export type BriefInputKind = z.infer<typeof BriefInputKind>;

export const BriefInputStatus = z.enum(['missing', 'outdated', 'degraded', 'truncated']);
export type BriefInputStatus = z.infer<typeof BriefInputStatus>;

export const BriefMissingInput = z.object({
  input: BriefInputKind,
  status: BriefInputStatus,
  /** Blast `BlastDegradedReason`, `github_unavailable`, a spec path, etc. */
  reason: z.string().nullable(),
});
export type BriefMissingInput = z.infer<typeof BriefMissingInput>;

export const PrBrief = z.object({
  summary: z.string(),
  risks: Risks,
  review_focus: z.array(ReviewFocusItem),
  head_sha: z.string(),
  /** ISO timestamp. */
  generated_at: z.string(),
  provider: z.string(),
  model: z.string(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  cost_usd: z.number().nullable(),
  missing_inputs: z.array(BriefMissingInput),
  intent: Intent.optional(),
  blast: BlastRadius.optional(),
  history: PrHistory.optional(),
});
export type PrBrief = z.infer<typeof PrBrief>;

export const PrBriefResponse = z.object({
  brief: PrBrief.nullable(),
  stale: z.boolean(),
  current_head_sha: z.string(),
});
export type PrBriefResponse = z.infer<typeof PrBriefResponse>;
