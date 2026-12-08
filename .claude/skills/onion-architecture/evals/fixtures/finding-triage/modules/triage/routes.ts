import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { TriageRepository } from './repository.js';
import { TriageService } from './service.js';
import { TRIAGE_STATES } from './constants.js';

const TransitionBody = z.object({ state: z.enum(TRIAGE_STATES) });

export default async function triageRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const service = new TriageService(new TriageRepository(app.container.db));

  r.post('/findings/:id/triage', { schema: { params: IdParams, body: TransitionBody } }, async (req) => {
    const ctx = await getContext(app.container, req);
    const state = await service.transition(ctx.workspaceId, ctx.userId, req.params.id, req.body.state);
    return { state };
  });
}
