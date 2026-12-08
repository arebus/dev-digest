import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { NotificationsService } from './service.js';

const NotifyParams = z.object({
  repoId: z.string().uuid(),
  reviewId: z.string().uuid(),
});

export default async function notificationsRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const service = new NotificationsService(app.container);

  r.post('/repos/:repoId/reviews/:reviewId/notify', { schema: { params: NotifyParams } }, async (req) => {
    const ctx = await getContext(req);
    const sent = await service.notifyReviewFinished(ctx.workspaceId, req.params.repoId, req.params.reviewId);
    return { sent };
  });
}
