import type { McpServer } from '@modelcontextprotocol/server';
import { TOOL_DESCRIPTIONS } from '../descriptions.js';
import { respond } from '../errors.js';
import { getBlastRadiusInput, getBlastRadiusOutput } from '../schemas.js';
import { READ_ONLY, type ToolDeps } from './types.js';

export function registerGetBlastRadius(server: McpServer, { api, resolver }: ToolDeps): void {
  server.registerTool(
    'get_blast_radius',
    {
      description: TOOL_DESCRIPTIONS.get_blast_radius,
      inputSchema: getBlastRadiusInput,
      outputSchema: getBlastRadiusOutput,
      annotations: READ_ONLY,
    },
    ({ repo: input, pr }) =>
      respond(
        async () => {
          const repo = await resolver.repo(input);
          const pull = await resolver.pull(repo, pr);
          const blast = await api.getBlastRadius(pull.id);
          return {
            changed_symbols: blast.changed_symbols,
            downstream: blast.downstream,
            summary: blast.summary,
            degraded: blast.degraded ?? false,
            reason: blast.reason ?? null,
          };
        },
        () => resolver.clearCache(),
      ),
  );
}
