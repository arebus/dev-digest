import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  EvalCaseInput,
  EvalCasePatch,
  EvalCasePreviewQuery,
  EvalCompareQuery,
  EvalPromoteBody,
  EvalRunListQuery,
  EvalRunStartInput,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { EvalRepository } from './repository.js';
import { EvalRunExecutor } from './run-executor.js';
import { EvalService } from './service.js';

/**
 * eval module — composition point (repository + executor + service).
 *   GET    /findings/:id/eval-case/preview   → pre-filled case (writes nothing)
 *   GET    /pulls/:id/eval-case-links        → finding → case links
 *   POST   /agents/:id/eval-cases            → save a case
 *   GET    /agents/:id/eval-cases            → list cases (+ last result)
 *   GET|PATCH|DELETE /eval-cases/:id
 *   POST   /agents/:id/eval-runs             → start a frozen run (202)
 *   POST   /eval-runs/run-all                → start runs for every eligible agent (202)
 *   GET    /agents/:id/eval-runs             → run page + trend
 *   GET    /eval-runs/compare?a=&b=
 *   GET    /eval-runs/:id                    → polled by the client (no rate limit)
 *   POST   /eval-runs/:id/cancel
 *   POST   /eval-runs/:id/promote           → restore the run's system prompt (rate-limited)
 *   GET    /eval/dashboard
 */
const RUN_START_LIMIT = { rateLimit: { max: 5, timeWindow: '1 minute' } };

const PROMOTE_LIMIT = { rateLimit: { max: 5, timeWindow: '1 minute' } };

export default async function evalRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const repo = new EvalRepository(container.db);
  const executor = new EvalRunExecutor(
    repo,
    (provider) => container.llm(provider),
    () => new Date(),
    app.log,
  );
  const service = new EvalService(repo, container.agentsRepo, executor, () => new Date(), app.log);
  const ws = async (req: Parameters<typeof getContext>[1]) =>
    (await getContext(container, req)).workspaceId;

  app.get(
    '/findings/:id/eval-case/preview',
    { schema: { params: IdParams, querystring: EvalCasePreviewQuery } },
    async (req) => service.preview(await ws(req), req.params.id, req.query.scope),
  );

  app.get('/pulls/:id/eval-case-links', { schema: { params: IdParams } }, async (req) =>
    service.linksForPull(await ws(req), req.params.id),
  );

  app.post(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, body: EvalCaseInput } },
    async (req, reply) => {
      const created = await service.createCase(await ws(req), req.params.id, req.body);
      return reply.code(201).send(created);
    },
  );

  app.get('/agents/:id/eval-cases', { schema: { params: IdParams } }, async (req) =>
    service.listCases(await ws(req), req.params.id),
  );

  app.get('/eval-cases/:id', { schema: { params: IdParams } }, async (req) =>
    service.getCase(await ws(req), req.params.id),
  );

  app.patch(
    '/eval-cases/:id',
    { schema: { params: IdParams, body: EvalCasePatch } },
    async (req) => service.updateCase(await ws(req), req.params.id, req.body),
  );

  app.delete('/eval-cases/:id', { schema: { params: IdParams } }, async (req) =>
    service.deleteCase(await ws(req), req.params.id),
  );

  app.post(
    '/agents/:id/eval-runs',
    { schema: { params: IdParams, body: EvalRunStartInput.optional() }, config: RUN_START_LIMIT },
    async (req, reply) => {
      const started = await service.startRun(await ws(req), req.params.id, req.body?.trials ?? 1);
      return reply.code(202).send(started);
    },
  );

  // Static paths before `/eval-runs/:id`.
  app.post(
    '/eval-runs/run-all',
    { schema: { body: EvalRunStartInput.optional() }, config: RUN_START_LIMIT },
    async (req, reply) => {
      const res = await service.runAll(await ws(req), req.body?.trials ?? 1);
      return reply.code(202).send(res);
    },
  );

  app.get(
    '/agents/:id/eval-runs',
    { schema: { params: IdParams, querystring: EvalRunListQuery } },
    async (req) => service.listRuns(await ws(req), req.params.id, req.query),
  );

  app.get('/eval-runs/compare', { schema: { querystring: EvalCompareQuery } }, async (req) =>
    service.compare(await ws(req), req.query.a, req.query.b),
  );

  app.get(
    '/eval-runs/:id',
    { schema: { params: IdParams }, config: { rateLimit: false } },
    async (req) => service.getRun(await ws(req), req.params.id),
  );

  app.post('/eval-runs/:id/cancel', { schema: { params: IdParams } }, async (req) =>
    service.cancel(await ws(req), req.params.id),
  );

  app.post(
    '/eval-runs/:id/promote',
    { schema: { params: IdParams, body: EvalPromoteBody }, config: PROMOTE_LIMIT },
    async (req) => service.promote(await ws(req), req.params.id, req.body.expected_agent_version),
  );

  app.get('/eval/dashboard', async (req) => service.dashboard(await ws(req)));

  // Boot reaper: this process has no in-flight eval runs yet, so every
  // `running` row is orphaned (single API instance per DB).
  try {
    const reaped = await service.reapStaleRuns();
    if (reaped > 0) app.log.info({ reaped }, 'reaped stale running eval runs on boot');
  } catch (err) {
    app.log.warn({ err: (err as Error).message }, 'eval stale-run reaping failed (non-fatal)');
  }
}
