import type { McpServer } from '@modelcontextprotocol/server';
import { TOOL_DESCRIPTIONS } from '../descriptions.js';
import { respond } from '../errors.js';
import { projectAgents } from '../format.js';
import { listAgentsInput, listAgentsOutput } from '../schemas.js';
import { READ_ONLY, type ToolDeps } from './types.js';

export function registerListAgents(server: McpServer, { api }: ToolDeps): void {
  server.registerTool(
    'list_agents',
    {
      description: TOOL_DESCRIPTIONS.list_agents,
      inputSchema: listAgentsInput,
      outputSchema: listAgentsOutput,
      annotations: READ_ONLY,
    },
    ({ include_disabled }) =>
      respond(async () => ({ agents: projectAgents(await api.listAgents(), include_disabled) })),
  );
}
