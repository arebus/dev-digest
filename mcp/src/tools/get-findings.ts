import type { McpServer } from '@modelcontextprotocol/server';
import { ApiError } from '../api.js';
import type { RunDetail, Severity } from '@devdigest/shared';
import { MESSAGES, TOOL_DESCRIPTIONS } from '../descriptions.js';
import { respond, ToolError } from '../errors.js';
import { elapsedSeconds, selectFindings } from '../format.js';
import { isUuid } from '../resolve.js';
import { getFindingsInput, getFindingsOutput } from '../schemas.js';
import { READ_ONLY, type ToolDeps } from './types.js';

interface Target {
  run_id?: string | undefined;
  repo?: string | undefined;
  pr?: number | string | undefined;
  agent?: string | undefined;
}

interface Selection {
  minSeverity: Severity;
  limit: number;
  detailed: boolean;
}

export function registerGetFindings(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'get_findings',
    {
      description: TOOL_DESCRIPTIONS.get_findings,
      inputSchema: getFindingsInput,
      outputSchema: getFindingsOutput,
      annotations: READ_ONLY,
    },
    (args) =>
      respond(
        async () => {
          const run = await fetchRun(deps, await targetRunId(deps, args));
          return report(run, deps.now(), {
            minSeverity: args.min_severity,
            limit: args.limit,
            detailed: args.detailed,
          });
        },
        () => deps.resolver.clearCache(),
      ),
  );
}

/** `run_id` wins; otherwise the latest run, in any status, of repo + pr (and agent). */
async function targetRunId({ api, resolver }: ToolDeps, target: Target): Promise<string> {
  if (target.run_id) return target.run_id.trim();
  if (!target.repo || target.pr === undefined) throw new ToolError(MESSAGES.missing_target);

  const repo = await resolver.repo(target.repo);
  const pr = await resolver.pull(repo, target.pr);
  const agentId = target.agent ? (await resolver.agent(target.agent)).id : undefined;
  const latest = (await api.listPullRuns(pr.id)).find(
    (run) => !agentId || run.agent_id === agentId,
  );
  if (!latest) throw new ToolError(MESSAGES.no_finished_runs(pr.label, repo.fullName));
  return latest.run_id;
}

async function fetchRun({ api }: ToolDeps, runId: string): Promise<RunDetail> {
  const notFound = () => new ToolError(MESSAGES.run_not_found(runId));
  // The API only knows uuids; anything else cannot be a run.
  if (!isUuid(runId)) throw notFound();
  try {
    return await api.getRun(runId);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) throw notFound();
    throw err;
  }
}

function report(run: RunDetail, now: number, selection: Selection) {
  const base = {
    run_id: run.run_id,
    agent: run.agent_name,
    verdict: null,
    score: null,
    blockers: null,
    summary: null,
    findings: [],
    total: 0,
    truncated: false,
  };

  if (run.status === 'done') {
    return {
      ...base,
      status: 'done',
      verdict: run.review?.verdict ?? null,
      score: run.review?.score ?? run.score,
      blockers: run.blockers,
      summary: run.review?.summary ?? null,
      ...selectFindings(run.review?.findings ?? [], selection),
    };
  }

  if (run.status === 'failed' || run.status === 'cancelled') {
    const error = run.error || run.status;
    return {
      ...base,
      status: run.status,
      error,
      next: MESSAGES.next_failed(error.replace(/\.+$/, '')),
    };
  }

  return {
    ...base,
    status: 'running',
    next: MESSAGES.next_running(elapsedSeconds(run.ran_at, now)),
  };
}
