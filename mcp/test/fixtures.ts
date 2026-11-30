/** In-memory fake of the `DevDigestApi` port plus the data it serves. */
import { ApiError, type DevDigestApi } from '../src/api.js';
import type {
  Agent,
  BlastRadius,
  ConventionCandidate,
  FindingRecord,
  PullLookup,
  Repo,
  RunDetail,
  RunSummary,
  ReviewRunResponse,
} from '@devdigest/shared';

export const IDS = {
  repo: '11111111-1111-4111-8111-111111111111',
  pr: '22222222-2222-4222-8222-222222222222',
  security: '33333333-3333-4333-8333-333333333333',
  performance: '44444444-4444-4444-8444-444444444444',
  disabled: '55555555-5555-4555-8555-555555555555',
  run: '66666666-6666-4666-8666-666666666666',
  newRun: '77777777-7777-4777-8777-777777777777',
  unknown: '99999999-9999-4999-8999-999999999999',
};

export function agent(id: string, name: string, enabled = true): Agent {
  return {
    id,
    name,
    description: `${name} reviewer`,
    provider: 'openai',
    model: 'gpt-4.1',
    system_prompt: 'SECRET PROMPT',
    enabled,
    version: 1,
    strategy: 'single-pass',
    ci_fail_on: 'critical',
    repo_intel: true,
  };
}

export const repo: Repo = {
  id: IDS.repo,
  workspace_id: 'ws',
  owner: 'Acme',
  name: 'api',
  full_name: 'Acme/api',
  default_branch: 'main',
  clone_path: '/tmp/clone',
  last_polled_at: null,
  created_by: null,
};

export function finding(overrides: Partial<FindingRecord> = {}): FindingRecord {
  return {
    id: 'f',
    review_id: 'rev',
    severity: 'WARNING',
    category: 'bug',
    title: 'A finding',
    file: 'src/a.ts',
    start_line: 12,
    end_line: 18,
    rationale: 'because',
    suggestion: 'do this',
    confidence: 0.5,
    accepted_at: null,
    dismissed_at: null,
    ...overrides,
  };
}

export function runDetail(overrides: Partial<RunDetail> = {}): RunDetail {
  return {
    run_id: IDS.run,
    pr_id: IDS.pr,
    agent_id: IDS.security,
    agent_name: 'Security',
    provider: 'openai',
    model: 'gpt-4.1',
    status: 'done',
    error: null,
    duration_ms: 1000,
    tokens_in: 10,
    tokens_out: 10,
    cost_usd: 0.01,
    findings_count: 1,
    grounding: '1/1',
    ran_at: '2026-01-01T00:00:00.000Z',
    score: 40,
    blockers: 1,
    review: { verdict: 'request_changes', summary: 'Fix it', score: 40, findings: [finding()] },
    ...overrides,
  };
}

export class FakeApi implements DevDigestApi {
  agents: Agent[] = [
    agent(IDS.security, 'Security'),
    agent(IDS.performance, 'Performance'),
    agent(IDS.disabled, 'Style', false),
  ];
  repos: Repo[] = [repo];
  conventions: ConventionCandidate[] = [];
  blast: BlastRadius = {
    changed_symbols: [{ name: 'toDto', file: 'src/helpers.ts', kind: 'function' }],
    downstream: [
      {
        symbol: 'toDto',
        callers: [
          {
            name: 'list',
            file: 'src/routes.ts',
            line: 12,
            endpoints: ['GET /things'],
            crons: [],
          },
        ],
        endpoints_affected: ['GET /things'],
        crons_affected: [],
      },
    ],
    summary: '1 symbol · 1 caller · 1 endpoint · 0 crons',
    degraded: false,
    reason: null,
  };
  runs: RunDetail[] = [runDetail()];
  /** Run already in progress for the PR: `startReview` reuses it. */
  activeRunId: string | null = null;
  /** When set, every call throws it. */
  failure: Error | null = null;
  readonly calls: string[] = [];

  private record(call: string): void {
    this.calls.push(call);
    if (this.failure) throw this.failure;
  }

  async listAgents() {
    this.record('listAgents');
    return this.agents;
  }

  async listRepos() {
    this.record('listRepos');
    return this.repos;
  }

  async lookupPull(repoFullName: string, number: number): Promise<PullLookup> {
    this.record(`lookupPull ${repoFullName} ${number}`);
    if (number !== 42) throw new ApiError(404, 'pr_not_found', 'Pull request not imported');
    return { repo_id: IDS.repo, pr_id: IDS.pr, number, title: 'T', status: 'open' };
  }

  async listPullRuns(prId: string): Promise<RunSummary[]> {
    this.record(`listPullRuns ${prId}`);
    return this.runs.filter((r) => r.pr_id === prId);
  }

  async getRun(runId: string): Promise<RunDetail> {
    this.record(`getRun ${runId}`);
    const run = this.runs.find((r) => r.run_id === runId);
    if (!run) throw new ApiError(404, 'not_found', 'Run not found');
    return run;
  }

  async startReview(prId: string, agentId: string): Promise<ReviewRunResponse> {
    this.record(`startReview ${prId} ${agentId}`);
    if (prId !== IDS.pr) throw new ApiError(404, 'not_found', 'Pull request not found');
    const target = this.agents.find((a) => a.id === agentId)!;
    if (!target.enabled) throw new ApiError(409, 'agent_disabled', 'Agent is disabled');
    return {
      pr_id: prId,
      reviews: [],
      runs: [
        {
          run_id: this.activeRunId ?? IDS.newRun,
          agent_id: target.id,
          agent_name: target.name,
          reused: this.activeRunId !== null,
        },
      ],
    };
  }

  async listConventions(repoId: string) {
    this.record(`listConventions ${repoId}`);
    return this.conventions;
  }

  async getBlastRadius(prId: string): Promise<BlastRadius> {
    this.record(`getBlastRadius ${prId}`);
    if (prId !== IDS.pr) throw new ApiError(404, 'not_found', 'Pull request not found');
    return this.blast;
  }
}
