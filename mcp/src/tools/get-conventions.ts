import type { McpServer } from '@modelcontextprotocol/server';
import { MESSAGES, TOOL_DESCRIPTIONS } from '../descriptions.js';
import { respond } from '../errors.js';
import { selectConventions } from '../format.js';
import { getConventionsInput, getConventionsOutput } from '../schemas.js';
import { READ_ONLY, type ToolDeps } from './types.js';

export function registerGetConventions(server: McpServer, { api, resolver }: ToolDeps): void {
  server.registerTool(
    'get_conventions',
    {
      description: TOOL_DESCRIPTIONS.get_conventions,
      inputSchema: getConventionsInput,
      outputSchema: getConventionsOutput,
      annotations: READ_ONLY,
    },
    ({ repo: input, include_pending, limit }) =>
      respond(
        async () => {
          const repo = await resolver.repo(input);
          const selected = selectConventions(await api.listConventions(repo.id), {
            includePending: include_pending,
            limit,
          });
          return {
            repo: repo.fullName,
            ...selected,
            ...(selected.total === 0 ? { hint: MESSAGES.conventions_empty } : {}),
          };
        },
        () => resolver.clearCache(),
      ),
  );
}
