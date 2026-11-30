import type { McpServer } from '@modelcontextprotocol/server';
import { MESSAGES, TOOL_DESCRIPTIONS } from '../descriptions.js';
import { respond } from '../errors.js';
import { getBlastRadiusInput, getBlastRadiusOutput } from '../schemas.js';
import { READ_ONLY } from './types.js';

/**
 * Stub: validates the arguments and calls nothing.
 *
 * TODO (M4 homework): add an API route that maps the internal `BlastResult`
 * (server repo-intel/types.ts, `RepoIntelService.getBlastRadius`) to the shared
 * `BlastRadius` contract, and call it from here.
 */
export function registerGetBlastRadius(server: McpServer): void {
  server.registerTool(
    'get_blast_radius',
    {
      description: TOOL_DESCRIPTIONS.get_blast_radius,
      inputSchema: getBlastRadiusInput,
      outputSchema: getBlastRadiusOutput,
      annotations: READ_ONLY,
    },
    () =>
      respond(async () => ({
        status: 'not_implemented',
        changed_symbols: [],
        downstream: [],
        summary: '',
        message: MESSAGES.blast_stub,
      })),
  );
}
