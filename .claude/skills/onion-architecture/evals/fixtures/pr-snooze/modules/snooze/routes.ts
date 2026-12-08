import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { SnoozeService } from './service.js';
import { MAX_SNOOZE_DAYS } from './constants.js';

const SnoozeBody = z.object({
  pull_id: z.string().uuid(),
  hours: z.number().int().positive().max(MAX_SNOOZE_DAYS * 24).optional(),
});
const PullParams = z.object({ pullId: z.string().uuid() });

export default async function snoozeRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const service = new SnoozeService(app.container.snoozeRepo);

  r.get('/snoozes', async (req) => {
    const ctx = await getContext(app.container, req);
    return service.listActive(ctx.workspaceId, ctx.userId);
  });

  r.post('/snoozes', { schema: { body: SnoozeBody } }, async (req, reply) => {
    const ctx = await getContext(app.container, req);
    const snooze = await service.snooze(ctx.workspaceId, ctx.userId, {
      pullId: req.body.pull_id,
      hours: req.body.hours,
    });
    return reply.code(201).send(snooze);
  });

  r.delete('/snoozes/:pullId', { schema: { params: PullParams } }, async (req, reply) => {
    const ctx = await getContext(app.container, req);
    await service.unsnooze(ctx.workspaceId, ctx.userId, req.params.pullId);
    return reply.code(204).send();
  });
}
