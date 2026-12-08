import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { LabelsRepository } from './repository.js';
import { LabelsService } from './service.js';

const PullParams = z.object({ pullId: z.string().uuid() });
const LabelParams = PullParams.extend({ labelId: z.string().uuid() });
const AddLabelBody = z.object({
  name: z.string().min(1),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
});

export default async function labelsRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const service = new LabelsService(new LabelsRepository(app.container));

  r.get('/pulls/:pullId/labels', { schema: { params: PullParams } }, async (req) => {
    const ctx = await getContext(req);
    return service.list(ctx.workspaceId, req.params.pullId);
  });

  r.post('/pulls/:pullId/labels', { schema: { params: PullParams, body: AddLabelBody } }, async (req, reply) => {
    const ctx = await getContext(req);
    try {
      const label = await service.add(ctx.workspaceId, req.params.pullId, req.body.name, req.body.color);
      return reply.code(201).send(label);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        return reply.code(409).send({ error: { code: 'label_exists', message: 'label already on this PR' } });
      }
      throw err;
    }
  });

  r.delete('/pulls/:pullId/labels/:labelId', { schema: { params: LabelParams } }, async (req, reply) => {
    const ctx = await getContext(req);
    await service.remove(ctx.workspaceId, req.params.pullId, req.params.labelId);
    return reply.code(204).send();
  });
}
