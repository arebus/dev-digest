/** Tool input/output schemas: flat inputs, trimmed model-facing outputs. */
import { z } from 'zod/v4';
import { PARAM_DESCRIPTIONS as D } from './descriptions.js';

const severity = z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']);

const repo = z.string().min(1).describe(D.repo);
const pr = z.union([z.number().int().positive(), z.string().min(1)]).describe(D.pr);
const agent = z.string().min(1).describe(D.agent);

export const listAgentsInput = z.object({
  include_disabled: z.boolean().default(false).describe(D.include_disabled),
});

export const listAgentsOutput = z.object({
  agents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string(),
      model: z.string(),
      enabled: z.boolean(),
    }),
  ),
});

export const runAgentOnPrInput = z.object({ repo, pr, agent });

export const runAgentOnPrOutput = z.object({
  run_id: z.string(),
  status: z.literal('running'),
  reused: z.boolean(),
  repo: z.string(),
  pr: z.union([z.number(), z.string()]),
  agent: z.object({ id: z.string(), name: z.string() }),
  next: z.string(),
});

export const getFindingsInput = z.object({
  run_id: z.string().describe(D.run_id).optional(),
  repo: repo.optional(),
  pr: pr.optional(),
  agent: agent.optional(),
  min_severity: severity.default('SUGGESTION').describe(D.min_severity),
  limit: z.number().int().min(1).max(50).default(20).describe(D.limit),
  detailed: z.boolean().default(false).describe(D.detailed),
});

export const getFindingsOutput = z.object({
  run_id: z.string(),
  agent: z.string().nullable(),
  status: z.enum(['running', 'done', 'failed', 'cancelled']),
  verdict: z.string().nullable(),
  score: z.number().nullable(),
  blockers: z.number().nullable(),
  summary: z.string().nullable(),
  findings: z.array(
    z.object({
      severity,
      title: z.string(),
      file: z.string(),
      lines: z.string(),
      category: z.string(),
      rationale: z.string().optional(),
      suggestion: z.string().nullable().optional(),
    }),
  ),
  total: z.number().int(),
  truncated: z.boolean(),
  error: z.string().optional(),
  next: z.string().optional(),
});

export const getConventionsInput = z.object({
  repo,
  include_pending: z.boolean().default(false).describe(D.include_pending),
  limit: z.number().int().min(1).max(100).default(50).describe(D.conventions_limit),
});

export const getConventionsOutput = z.object({
  repo: z.string(),
  conventions: z.array(
    z.object({ rule: z.string(), evidence_path: z.string(), confidence: z.number() }),
  ),
  total: z.number().int(),
  truncated: z.boolean(),
  hint: z.string().optional(),
});

export const getBlastRadiusInput = z.object({ repo, pr });

/** Mirrors `BlastRadius` from the shared contracts (brief.ts). */
export const getBlastRadiusOutput = z.object({
  changed_symbols: z.array(z.object({ name: z.string(), file: z.string(), kind: z.string() })),
  downstream: z.array(
    z.object({
      symbol: z.string(),
      callers: z.array(
        z.object({
          name: z.string(),
          file: z.string(),
          line: z.number().int(),
          endpoints: z.array(z.string()).optional(),
          crons: z.array(z.string()).optional(),
        }),
      ),
      endpoints_affected: z.array(z.string()),
      crons_affected: z.array(z.string()),
    }),
  ),
  summary: z.string(),
  degraded: z.boolean(),
  reason: z
    .enum(['flag_off', 'index_failed', 'index_partial', 'repo_too_large', 'no_data'])
    .nullable(),
});
