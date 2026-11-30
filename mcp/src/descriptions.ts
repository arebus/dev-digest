/**
 * Model-facing texts, copied VERBATIM from docs/plans/mcp-server.md
 * ("Фінальні описи"). Do not rephrase, shorten or extend them.
 */

export const TOOL_DESCRIPTIONS = {
  list_agents:
    'List the DevDigest reviewer agents configured locally (id, name, model, enabled). Use a returned name or id as `agent` in run_agent_on_pr.',
  run_agent_on_pr:
    'Start a DevDigest AI code review of a pull request with one reviewer agent. Non-blocking: returns run_id immediately, then call get_findings with it. Uses paid LLM tokens.',
  get_findings:
    'Get the verdict and findings of a DevDigest review run. Pass run_id from run_agent_on_pr, or repo + pr for the latest run. If still running, returns status and when to retry.',
  get_conventions:
    'Get the house coding conventions DevDigest extracted for a repo (rule + evidence file). Accepted conventions only unless include_pending is true.',
  get_blast_radius:
    'Blast radius (impact map) of a pull request: changed symbols and their downstream callers and endpoints. Not implemented yet: returns status not_implemented.',
} as const;

export const PARAM_DESCRIPTIONS = {
  repo: 'Repository as owner/name, e.g. acme/api',
  pr: 'Pull request number, e.g. 42',
  agent: 'Agent name or id from list_agents, e.g. Security',
  run_id: 'run_id returned by run_agent_on_pr',
  min_severity: 'Lowest severity to include; default SUGGESTION (all)',
  limit: 'Max items returned; default 20',
  /** `limit` of get_conventions, whose default is 50. */
  conventions_limit: 'Max items returned; default 50',
  detailed: 'Also include rationale and suggestion (more tokens)',
  include_disabled: 'Also include disabled agents',
  include_pending: 'Also include not-yet-accepted conventions',
} as const;

/** Error texts and `next` hints; arguments fill the `<…>` placeholders. */
export const MESSAGES = {
  agent_not_found: (agent: string, names: string) =>
    `Agent "${agent}" not found. Available: ${names}. Call list_agents.`,
  agent_disabled: (agent: string) =>
    `Agent "${agent}" is disabled. Enable it on the Agents page or pick another from list_agents.`,
  repo_not_found: (repo: string, fullNames: string) =>
    `Repo "${repo}" is not added in DevDigest. Known: ${fullNames}. Add it in the DevDigest UI.`,
  pr_not_found: (pr: string | number, repo: string) =>
    `PR #${pr} is not imported in ${repo}. Import it in the DevDigest UI, then retry.`,
  run_not_found: (runId: string) =>
    `Run ${runId} not found. Use the run_id returned by run_agent_on_pr.`,
  no_finished_runs: (pr: string | number, repo: string) =>
    `No finished runs for PR #${pr} in ${repo}. Start one with run_agent_on_pr.`,
  missing_target: 'Pass run_id (from run_agent_on_pr) or repo and pr.',
  rate_limited: 'Review rate limit (10/min) hit. Retry in ~60s.',
  api_unreachable: (url: string) =>
    `DevDigest API is not reachable at ${url}. Start it with ./scripts/dev.sh.`,
  api_error: (code: string, message: string) => `DevDigest API error ${code}: ${message}.`,
  next_after_start: 'Call get_findings with run_id in ~30-60s; reviews usually take 1-3 min.',
  next_running: (seconds: number) =>
    `Still running (${seconds}s elapsed). Call get_findings again in ~30s.`,
  next_failed: (error: string) => `Run failed: ${error}. Re-run with run_agent_on_pr.`,
  conventions_empty: 'No conventions yet. Extract them on the Conventions page in the DevDigest UI.',
  blast_stub: 'Blast radius is not implemented yet (M4 homework).',
} as const;
