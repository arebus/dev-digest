import type { McpServer } from '@modelcontextprotocol/server';
import { ApiError, type DevDigestApi } from '../api.js';
import { MESSAGES, TOOL_DESCRIPTIONS } from '../descriptions.js';
import { respond, ToolError } from '../errors.js';
import type { PrRef, RepoRef } from '../resolve.js';
import { runAgentOnPrInput, runAgentOnPrOutput } from '../schemas.js';
import type { ToolDeps } from './types.js';

export function registerRunAgentOnPr(server: McpServer, { api, resolver }: ToolDeps): void {
  server.registerTool(
    'run_agent_on_pr',
    {
      description: TOOL_DESCRIPTIONS.run_agent_on_pr,
      inputSchema: runAgentOnPrInput,
      outputSchema: runAgentOnPrOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    (args) =>
      respond(
        async () => {
          const repo = await resolver.repo(args.repo);
          const pr = await resolver.pull(repo, args.pr);
          const agent = await resolver.agent(args.agent);
          const run = await start(api, repo, pr, agent);
          return {
            run_id: run.run_id,
            status: 'running',
            reused: run.reused,
            repo: repo.fullName,
            pr: pr.label,
            agent: { id: agent.id, name: agent.name },
            next: MESSAGES.next_after_start,
          };
        },
        () => resolver.clearCache(),
      ),
  );
}

/**
 * Starts (or reuses) a run without waiting for it. Whether the agent may run is
 * the server's rule; this only translates its answer.
 */
async function start(
  api: DevDigestApi,
  repo: RepoRef,
  pr: PrRef,
  agent: { id: string; name: string },
) {
  try {
    const run = (await api.startReview(pr.id, agent.id)).runs[0];
    if (!run) throw new ToolError(MESSAGES.api_error('no_run', 'No run was started'));
    return run;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'agent_disabled') {
      throw new ToolError(MESSAGES.agent_disabled(agent.name));
    }
    // A uuid `pr` is not looked up first, so an unknown one surfaces here.
    if (err instanceof ApiError && err.status === 404 && pr.id === pr.label) {
      throw new ToolError(MESSAGES.pr_not_found(pr.label, repo.fullName));
    }
    throw err;
  }
}
