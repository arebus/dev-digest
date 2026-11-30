import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError, ApiUnreachableError } from '../src/api.js';
import { createServer } from '../src/server.js';
import { FakeApi, finding, IDS, runDetail } from './fixtures.js';

const NOW = Date.parse('2026-01-01T00:00:45.000Z');

let api: FakeApi;
let client: Client;

beforeEach(async () => {
  api = new FakeApi();
  const server = createServer({ api, now: () => NOW });
  client = new Client({ name: 'test', version: '0' });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  // The client validates structuredContent against the schemas it has listed.
  await client.listTools();
});

const call = (name: string, args: Record<string, unknown> = {}) =>
  client.callTool({ name, arguments: args });

const output = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await call(name, args);
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  const [block] = result.content as { type: string; text: string }[];
  expect(JSON.parse(block!.text)).toEqual(result.structuredContent);
  return result.structuredContent as Record<string, any>;
};

const errorOf = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await call(name, args);
  expect(result.isError).toBe(true);
  return (result.content as { text: string }[])[0]!.text;
};

const run = { repo: 'acme/api', pr: 42, agent: 'Security' };

// Literal copies of the approved texts (docs/plans/mcp-server.md).
const DESCRIPTIONS = {
  list_agents:
    'List the DevDigest reviewer agents configured locally (id, name, model, enabled). Use a returned name or id as `agent` in run_agent_on_pr.',
  run_agent_on_pr:
    'Start a DevDigest AI code review of a pull request with one reviewer agent. Non-blocking: returns run_id immediately, then call get_findings with it. Uses paid LLM tokens.',
  get_findings:
    'Get the verdict and findings of a DevDigest review run. Pass run_id from run_agent_on_pr, or repo + pr for the latest run. If still running, returns status and when to retry.',
  get_conventions:
    'Get the house coding conventions DevDigest extracted for a repo (rule + evidence file). Accepted conventions only unless include_pending is true.',
  get_blast_radius:
    'Blast radius of a pull request: changed symbols, their downstream callers (file:line) and affected HTTP endpoints and crons. Call before reviewing or changing shared code. degraded=true means best-effort data (see reason).',
};

const repoParam = 'Repository as owner/name, e.g. acme/api';
const prParam = 'Pull request number, e.g. 42';
const agentParam = 'Agent name or id from list_agents, e.g. Security';

const PARAMS: Record<string, Record<string, string>> = {
  list_agents: { include_disabled: 'Also include disabled agents' },
  run_agent_on_pr: { repo: repoParam, pr: prParam, agent: agentParam },
  get_findings: {
    run_id: 'run_id returned by run_agent_on_pr',
    repo: repoParam,
    pr: prParam,
    agent: agentParam,
    min_severity: 'Lowest severity to include; default SUGGESTION (all)',
    limit: 'Max items returned; default 20',
    detailed: 'Also include rationale and suggestion (more tokens)',
  },
  get_conventions: {
    repo: repoParam,
    include_pending: 'Also include not-yet-accepted conventions',
    limit: 'Max items returned; default 50',
  },
  get_blast_radius: { repo: repoParam, pr: prParam },
};

describe('tools/list', () => {
  it('exposes exactly the five tools with the approved descriptions', async () => {
    const { tools } = await client.listTools();
    expect(Object.fromEntries(tools.map((t) => [t.name, t.description]))).toEqual(DESCRIPTIONS);

    for (const tool of tools) {
      const properties = tool.inputSchema.properties as Record<string, { description?: string }>;
      expect(
        Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, v.description])),
        tool.name,
      ).toEqual(PARAMS[tool.name]);
      expect(tool.outputSchema?.type, tool.name).toBe('object');
      // Flat inputs: no nested objects or arrays.
      expect(JSON.stringify(properties)).not.toMatch(/"type":"(object|array)"/);
    }
    expect(client.getInstructions()).toBeUndefined();
  });

  it('marks only run_agent_on_pr as writing', async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      expect(tool.annotations, tool.name).toEqual(
        tool.name === 'run_agent_on_pr'
          ? { readOnlyHint: false, destructiveHint: false, openWorldHint: true }
          : { readOnlyHint: true, idempotentHint: true },
      );
    }
  });
});

describe('list_agents', () => {
  it('lists enabled agents without prompts', async () => {
    const { agents } = await output('list_agents');
    expect(agents).toHaveLength(2);
    expect(agents[0]).toEqual({
      id: IDS.security,
      name: 'Security',
      description: 'Security reviewer',
      model: 'gpt-4.1',
      enabled: true,
    });
  });

  it('includes disabled ones on request', async () => {
    expect((await output('list_agents', { include_disabled: true })).agents).toHaveLength(3);
  });

  it('points at dev.sh when the API is down', async () => {
    api.failure = new ApiUnreachableError('http://127.0.0.1:3001');
    expect(await errorOf('list_agents')).toBe(
      'DevDigest API is not reachable at http://127.0.0.1:3001. Start it with ./scripts/dev.sh.',
    );
  });
});

describe('run_agent_on_pr', () => {
  it('returns the run_id at once, without polling', async () => {
    expect(await output('run_agent_on_pr', run)).toEqual({
      run_id: IDS.newRun,
      status: 'running',
      reused: false,
      repo: 'Acme/api',
      pr: 42,
      agent: { id: IDS.security, name: 'Security' },
      next: 'Call get_findings with run_id in ~30-60s; reviews usually take 1-3 min.',
    });
    expect(api.calls.at(-1)).toBe(`startReview ${IDS.pr} ${IDS.security}`);
    expect(api.calls.some((c) => c.startsWith('getRun'))).toBe(false);
  });

  it('accepts a numeric string and reports a reused run', async () => {
    api.activeRunId = IDS.run;
    expect(await output('run_agent_on_pr', { ...run, pr: '42' })).toMatchObject({
      run_id: IDS.run,
      reused: true,
      pr: 42,
    });
  });

  it('translates agent_disabled', async () => {
    expect(await errorOf('run_agent_on_pr', { ...run, agent: 'style' })).toBe(
      'Agent "Style" is disabled. Enable it on the Agents page or pick another from list_agents.',
    );
  });

  it('translates unknown agent, repo and PR (number or uuid)', async () => {
    expect(await errorOf('run_agent_on_pr', { ...run, agent: 'nope' })).toBe(
      'Agent "nope" not found. Available: Security, Performance. Call list_agents.',
    );
    expect(await errorOf('run_agent_on_pr', { ...run, repo: 'a/b' })).toBe(
      'Repo "a/b" is not added in DevDigest. Known: Acme/api. Add it in the DevDigest UI.',
    );
    expect(await errorOf('run_agent_on_pr', { ...run, pr: 7 })).toBe(
      'PR #7 is not imported in Acme/api. Import it in the DevDigest UI, then retry.',
    );
    expect(await errorOf('run_agent_on_pr', { ...run, pr: IDS.unknown })).toBe(
      `PR #${IDS.unknown} is not imported in Acme/api. Import it in the DevDigest UI, then retry.`,
    );
  });

  it('translates the rate limit', async () => {
    api.startReview = async () => {
      throw new ApiError(429, 'internal_error', 'Rate limit exceeded');
    };
    expect(await errorOf('run_agent_on_pr', run)).toBe(
      'Review rate limit (10/min) hit. Retry in ~60s.',
    );
  });
});

describe('get_findings', () => {
  it('returns the verdict and compact findings of a done run', async () => {
    expect(await output('get_findings', { run_id: IDS.run })).toEqual({
      run_id: IDS.run,
      agent: 'Security',
      status: 'done',
      verdict: 'request_changes',
      score: 40,
      blockers: 1,
      summary: 'Fix it',
      findings: [
        {
          severity: 'WARNING',
          title: 'A finding',
          file: 'src/a.ts',
          lines: '12-18',
          category: 'bug',
        },
      ],
      total: 1,
      truncated: false,
    });
  });

  it('applies detailed, min_severity and limit', async () => {
    api.runs[0]!.review!.findings = [
      finding({ severity: 'SUGGESTION' }),
      finding({ severity: 'CRITICAL' }),
      finding({ severity: 'CRITICAL', suggestion: null }),
    ];
    const result = await output('get_findings', {
      run_id: IDS.run,
      min_severity: 'CRITICAL',
      limit: 1,
      detailed: true,
    });
    expect(result).toMatchObject({ total: 2, truncated: true });
    expect(result.findings).toEqual([expect.objectContaining({ rationale: 'because' })]);
  });

  it('says when to retry while running', async () => {
    api.runs = [runDetail({ status: 'running', review: null, score: null, blockers: null })];
    expect(await output('get_findings', { run_id: IDS.run })).toMatchObject({
      status: 'running',
      verdict: null,
      findings: [],
      next: 'Still running (45s elapsed). Call get_findings again in ~30s.',
    });
  });

  it.each([
    ['failed', 'LLM timeout.', 'Run failed: LLM timeout. Re-run with run_agent_on_pr.'],
    ['cancelled', null, 'Run failed: cancelled. Re-run with run_agent_on_pr.'],
  ])('reports a %s run', async (status, error, next) => {
    api.runs = [runDetail({ status, error, review: null })];
    expect(await output('get_findings', { run_id: IDS.run })).toMatchObject({
      status,
      error: error ?? status,
      findings: [],
      next,
    });
  });

  it('picks the latest run of repo + pr in any status, optionally by agent', async () => {
    api.runs = [
      runDetail({ run_id: IDS.newRun, status: 'running', review: null }),
      runDetail({ run_id: IDS.unknown, agent_id: IDS.performance, agent_name: 'Performance' }),
      runDetail(),
    ];
    const byPr = await output('get_findings', { repo: 'acme/api', pr: '42' });
    expect(byPr).toMatchObject({ run_id: IDS.newRun, status: 'running' });
    const byAgent = await output('get_findings', { repo: 'acme/api', pr: 42, agent: 'sec' });
    expect(byAgent.run_id).toBe(IDS.newRun);
    const other = await output('get_findings', { repo: 'acme/api', pr: 42, agent: 'Performance' });
    expect(other.run_id).toBe(IDS.unknown);
  });

  it('explains a PR without runs', async () => {
    api.runs = [];
    expect(await errorOf('get_findings', { repo: 'acme/api', pr: 42 })).toBe(
      'No finished runs for PR #42 in Acme/api. Start one with run_agent_on_pr.',
    );
  });

  it.each([{}, { repo: 'acme/api' }, { pr: 42 }])('needs a target: %j', async (args) => {
    expect(await errorOf('get_findings', args)).toBe(
      'Pass run_id (from run_agent_on_pr) or repo and pr.',
    );
  });

  it.each([IDS.unknown, 'not-a-uuid'])('reports run %s as not found', async (runId) => {
    expect(await errorOf('get_findings', { run_id: runId })).toBe(
      `Run ${runId} not found. Use the run_id returned by run_agent_on_pr.`,
    );
  });

  it('surfaces other API errors with their code', async () => {
    api.failure = new ApiError(500, 'internal_error', 'Internal error');
    expect(await errorOf('get_findings', { run_id: IDS.run })).toBe(
      'DevDigest API error internal_error: Internal error.',
    );
  });
});

describe('get_conventions', () => {
  const candidate = (rule: string, accepted: boolean, confidence: number) => ({
    id: rule,
    rule,
    evidence_path: 'src/a.ts',
    evidence_snippet: 'snippet',
    confidence,
    accepted,
  });

  it('returns accepted conventions, most confident first', async () => {
    api.conventions = [
      candidate('low', true, 0.1),
      candidate('pending', false, 1),
      candidate('high', true, 0.9),
    ];
    expect(await output('get_conventions', { repo: 'acme/api' })).toEqual({
      repo: 'Acme/api',
      conventions: [
        { rule: 'high', evidence_path: 'src/a.ts', confidence: 0.9 },
        { rule: 'low', evidence_path: 'src/a.ts', confidence: 0.1 },
      ],
      total: 2,
      truncated: false,
    });
    expect(
      await output('get_conventions', { repo: 'acme/api', include_pending: true, limit: 1 }),
    ).toMatchObject({ total: 3, truncated: true, conventions: [{ rule: 'pending' }] });
  });

  it('hints how to extract them when there are none', async () => {
    expect(await output('get_conventions', { repo: 'acme/api' })).toMatchObject({
      conventions: [],
      total: 0,
      hint: 'No conventions yet. Extract them on the Conventions page in the DevDigest UI.',
    });
  });

  it('recovers after a cached repo id disappears', async () => {
    await output('get_conventions', { repo: 'acme/api' });
    api.listConventions = async () => {
      throw new ApiError(404, 'not_found', 'Repo not found');
    };
    expect(await errorOf('get_conventions', { repo: 'acme/api' })).toBe(
      'DevDigest API error not_found: Repo not found.',
    );
    api.repos = [];
    expect(await errorOf('get_conventions', { repo: 'acme/api' })).toContain('Known: none.');
  });
});

describe('get_blast_radius', () => {
  const args = { repo: 'acme/api', pr: 42 };

  it('returns the API map of the resolved PR, without syncing', async () => {
    expect(await output('get_blast_radius', args)).toEqual(api.blast);
    expect(api.calls).toEqual([
      'listRepos',
      'lookupPull Acme/api 42',
      `getBlastRadius ${IDS.pr}`,
    ]);
  });

  it('accepts callers without per-caller endpoints and crons', async () => {
    api.blast = {
      ...api.blast,
      downstream: [
        {
          symbol: 'toDto',
          callers: [{ name: 'list', file: 'src/routes.ts', line: 12 }],
          endpoints_affected: [],
          crons_affected: [],
        },
      ],
    };
    expect(await output('get_blast_radius', args)).toEqual(api.blast);
  });

  it('fills in degraded and reason when the API omits them', async () => {
    api.blast = { changed_symbols: [], downstream: [], summary: '' };
    expect(await output('get_blast_radius', args)).toEqual({
      changed_symbols: [],
      downstream: [],
      summary: '',
      degraded: false,
      reason: null,
    });
    api.blast = { ...api.blast, degraded: true, reason: 'flag_off' };
    expect(await output('get_blast_radius', args)).toMatchObject({
      degraded: true,
      reason: 'flag_off',
    });
  });

  it('translates unknown repo and PR', async () => {
    expect(await errorOf('get_blast_radius', { ...args, repo: 'a/b' })).toBe(
      'Repo "a/b" is not added in DevDigest. Known: Acme/api. Add it in the DevDigest UI.',
    );
    expect(await errorOf('get_blast_radius', { ...args, pr: 7 })).toBe(
      'PR #7 is not imported in Acme/api. Import it in the DevDigest UI, then retry.',
    );
    expect(api.calls.some((c) => c.startsWith('getBlastRadius'))).toBe(false);
  });

  it('forgets cached ids after a 404', async () => {
    await output('get_blast_radius', args);
    api.getBlastRadius = async () => {
      throw new ApiError(404, 'not_found', 'Pull request not found');
    };
    expect(await errorOf('get_blast_radius', args)).toBe(
      'DevDigest API error not_found: Pull request not found.',
    );
    api.repos = [];
    expect(await errorOf('get_blast_radius', args)).toContain('Known: none.');
  });
});
