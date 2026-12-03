/** Builds the MCP server around a `DevDigestApi`; shared by stdio and tests. */
import { McpServer } from '@modelcontextprotocol/server';
import type { DevDigestApi } from './api.js';
import { Resolver } from './resolve.js';
import { registerGetBlastRadius } from './tools/get-blast-radius.js';
import { registerGetConventions } from './tools/get-conventions.js';
import { registerGetFindings } from './tools/get-findings.js';
import { registerListAgents } from './tools/list-agents.js';
import { registerRunAgentOnPr } from './tools/run-agent-on-pr.js';
import type { ToolDeps } from './tools/types.js';

export interface ServerOptions {
  api: DevDigestApi;
  /** Clock in epoch ms (elapsed time of a running review). */
  now?: () => number;
}

export function createServer({ api, now = Date.now }: ServerOptions): McpServer {
  // No `instructions`: they would cost context in every client session.
  const server = new McpServer({ name: 'devdigest', version: '0.0.0' });
  const deps: ToolDeps = { api, resolver: new Resolver(api), now };

  registerListAgents(server, deps);
  registerRunAgentOnPr(server, deps);
  registerGetFindings(server, deps);
  registerGetConventions(server, deps);
  registerGetBlastRadius(server, deps);

  return server;
}
