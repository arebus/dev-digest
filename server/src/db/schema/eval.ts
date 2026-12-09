import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  doublePrecision,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import type { EvalExpectation, EvalPrMeta } from '@devdigest/shared';
import { now } from './_shared';
import { workspaces } from './core';
import { pullRequests } from './pulls';
import { agents } from './agents';
import { findings } from './reviews';

// ============================================================ Eval / Conformance / Compose

export const evalCases = pgTable(
  'eval_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ownerKind: text('owner_kind', { enum: ['skill', 'agent'] })
      .notNull()
      .default('agent'),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    status: text('status', { enum: ['draft', 'confirmed'] })
      .notNull()
      .default('draft'),
    inputDiff: text('input_diff').notNull(),
    inputFiles: jsonb('input_files').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    inputMeta: jsonb('input_meta').$type<EvalPrMeta>().notNull(),
    expectedOutput: jsonb('expected_output').$type<EvalExpectation[]>().notNull(),
    notes: text('notes'),
    sourceFindingId: uuid('source_finding_id').references(() => findings.id, {
      onDelete: 'set null',
    }),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    agentNameUq: uniqueIndex('eval_cases_agent_name_uq').on(t.agentId, t.name),
    sourceFindingUq: uniqueIndex('eval_cases_source_finding_uq').on(t.sourceFindingId),
    agentStatusIdx: index('eval_cases_agent_status_idx').on(t.agentId, t.status),
  }),
);

/** Per-agent dataset version: +1 whenever the set/content of confirmed cases changes. */
export const evalDatasets = pgTable('eval_datasets', {
  agentId: uuid('agent_id')
    .primaryKey()
    .references(() => agents.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(0),
});

export interface EvalRunSnapshot {
  system_prompt: string;
  skills: { id: string; name: string; description: string; version: number; body: string }[];
  cases: {
    case_id: string;
    name: string;
    input_diff: string;
    pr_meta: EvalPrMeta;
    expectations: EvalExpectation[];
  }[];
}

export const evalRuns = pgTable(
  'eval_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    status: text('status', {
      enum: ['running', 'succeeded', 'partial', 'failed', 'cancelled'],
    }).notNull(),
    reason: text('reason'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    trials: integer('trials').notNull().default(1),
    datasetVersion: integer('dataset_version').notNull(),
    caseCount: integer('case_count').notNull(),
    agentVersion: integer('agent_version').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    strategy: text('strategy').notNull(),
    snapshot: jsonb('snapshot').$type<EvalRunSnapshot>().notNull(),
    progressCompleted: integer('progress_completed').notNull().default(0),
    progressTotal: integer('progress_total').notNull().default(0),
    recall: doublePrecision('recall'),
    precision: doublePrecision('precision'),
    groundingPassRate: doublePrecision('grounding_pass_rate'),
    casesPassed: integer('cases_passed').notNull().default(0),
    casesScored: integer('cases_scored').notNull().default(0),
    invalidCitations: integer('invalid_citations').notNull().default(0),
    unlabelledFindings: integer('unlabelled_findings').notNull().default(0),
    costUsd: doublePrecision('cost_usd'),
    costPartial: boolean('cost_partial').notNull().default(false),
  },
  (t) => ({
    oneRunningPerAgent: uniqueIndex('eval_runs_one_running_uq')
      .on(t.agentId)
      .where(sql`${t.status} = 'running'`),
    agentStartedIdx: index('eval_runs_agent_started_idx').on(t.agentId, t.startedAt.desc()),
    wsStartedIdx: index('eval_runs_ws_started_idx').on(t.workspaceId, t.startedAt.desc()),
  }),
);

export interface EvalResultFinding {
  file: string;
  start_line: number;
  end_line: number;
  severity: 'CRITICAL' | 'WARNING' | 'SUGGESTION';
  category: string;
  title: string;
}

export const evalRunResults = pgTable(
  'eval_run_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'cascade' }),
    /** No FK: the run keeps its frozen copy even after the case is deleted. */
    caseId: uuid('case_id').notNull(),
    caseName: text('case_name').notNull(),
    trial: integer('trial').notNull(),
    status: text('status', { enum: ['passed', 'failed', 'errored'] }).notNull(),
    error: text('error'),
    findings: jsonb('findings').$type<EvalResultFinding[]>().notNull().default(sql`'[]'::jsonb`),
    groundedCount: integer('grounded_count').notNull().default(0),
    droppedCount: integer('dropped_count').notNull().default(0),
    outcomes: jsonb('outcomes').$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
    durationMs: integer('duration_ms').notNull().default(0),
    costUsd: doublePrecision('cost_usd'),
  },
  (t) => ({
    runIdx: index('eval_run_results_run_idx').on(t.runId),
  }),
);

export const conformanceChecks = pgTable('conformance_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  specId: text('spec_id').notNull(),
  completenessPct: doublePrecision('completeness_pct'),
  items: jsonb('items'),
});

export const composedReviews = pgTable('composed_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  verdict: text('verdict'),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  githubReviewId: text('github_review_id'),
});
