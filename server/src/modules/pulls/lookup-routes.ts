import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { PullLookup } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { PullsService } from './service.js';

/** Largest value of a Postgres `integer` column; above it the query would 500. */
const MAX_PR_NUMBER = 2_147_483_647;

const LookupQuery = z.object({
  repo: z.string().regex(/^[^/\s]+\/[^/\s]+$/, 'Expected owner/name'),
  number: z.coerce.number().int().positive().max(MAX_PR_NUMBER),
});

/**
 *   GET /pulls/lookup?repo=owner/name&number=42 → PullLookup (persisted data only)
 *
 * A separate plugin so it stays apart from the GitHub-syncing handlers in
 * `routes.ts`. The static path wins over `GET /pulls/:id` in Fastify's router.
 */
export default async function pullsLookupRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new PullsService(container);

  app.get(
    '/pulls/lookup',
    { schema: { querystring: LookupQuery } },
    async (req): Promise<PullLookup> => {
      const { workspaceId } = await getContext(container, req);
      return service.lookup(workspaceId, req.query.repo, req.query.number);
    },
  );
}
