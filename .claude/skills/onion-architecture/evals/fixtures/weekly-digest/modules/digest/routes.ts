import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { WeeklyDigest } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { DigestService } from './service.js';

export default async function digestRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const service = new DigestService(app.container);

  r.get('/digest/weekly', { schema: { response: { 200: WeeklyDigest } } }, async (req) => {
    const ctx = await getContext(app.container, req);
    return service.weekly(ctx.workspaceId, new Date());
  });
}
