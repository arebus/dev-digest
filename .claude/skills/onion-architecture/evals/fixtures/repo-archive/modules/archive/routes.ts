import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ArchiveService } from './service.js';

export default async function archiveRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const service = new ArchiveService(app.container.archiveRepo, app.container.reviewRepo, () => app.container.archive());

  r.post('/reviews/:id/archive', { schema: { params: IdParams } }, async (req, reply) => {
    const ctx = await getContext(app.container, req);
    await service.archive(ctx.workspaceId, req.params.id);
    return reply.code(204).send();
  });

  r.get(
    '/reviews/:id/archive/url',
    { schema: { params: IdParams, response: { 200: z.object({ url: z.string().url() }) } } },
    async (req) => {
      const ctx = await getContext(app.container, req);
      return { url: await service.downloadUrl(ctx.workspaceId, req.params.id) };
    },
  );
}
