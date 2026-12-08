import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ChecksRepository } from './repository.js';
import { POLL_MS } from './constants.js';

export default async function checksRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const repo = new ChecksRepository(app.container.db);

  r.get('/runs/:id/progress', { schema: { params: IdParams } }, async (req, reply) => {
    const ctx = await getContext(app.container, req);
    reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    const timer = setInterval(async () => {
      const p = await repo.progress(ctx.workspaceId, req.params.id);
      if (!p) {
        reply.raw.write(`event: error\ndata: {"code":"not_found"}\n\n`);
        clearInterval(timer);
        reply.raw.end();
        return;
      }
      const percent = p.agentsTotal === 0 ? 0 : Math.round((p.agentsDone / p.agentsTotal) * 100);
      const finished = p.status === 'done' || p.status === 'failed' || p.agentsDone >= p.agentsTotal;
      reply.raw.write(`data: ${JSON.stringify({ percent, finished })}\n\n`);
      if (finished) {
        clearInterval(timer);
        reply.raw.end();
      }
    }, POLL_MS);
    req.raw.on('close', () => clearInterval(timer));
  });
}
