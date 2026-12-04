/**
 * Project Context HTTP module.
 *
 *   GET /repos/:id/context-docs           → ContextDocList
 *   GET /repos/:id/context-docs/content   → ContextDocContent (?path=)
 *   GET|PUT /agents/:id/context-docs      → AgentContextDocs (?repoId=)
 *   GET|PUT /skills/:id/context-docs      → SkillContextDocs (?repoId=)
 */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  ContextDocAttachmentSave,
  ContextDocContentQuery,
  ContextDocRepoQuery,
  type AgentContextDocs,
  type ContextDocContent,
  type ContextDocList,
  type SkillContextDocs,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

const walkLimit = { rateLimit: { max: 60, timeWindow: '1 minute' } };

export default async function contextDocsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;

  app.get(
    '/repos/:id/context-docs',
    { schema: { params: IdParams }, config: walkLimit },
    async (req): Promise<ContextDocList> => {
      const { workspaceId } = await getContext(container, req);
      return container.contextDocs.list(workspaceId, req.params.id);
    },
  );

  app.get(
    '/repos/:id/context-docs/content',
    { schema: { params: IdParams, querystring: ContextDocContentQuery }, config: walkLimit },
    async (req): Promise<ContextDocContent> => {
      const { workspaceId } = await getContext(container, req);
      return container.contextDocs.content(workspaceId, req.params.id, req.query.path);
    },
  );

  app.get(
    '/agents/:id/context-docs',
    { schema: { params: IdParams, querystring: ContextDocRepoQuery } },
    async (req): Promise<AgentContextDocs> => {
      const { workspaceId } = await getContext(container, req);
      return container.contextDocs.getAgentDocs(workspaceId, req.params.id, req.query.repoId);
    },
  );

  app.put(
    '/agents/:id/context-docs',
    { schema: { params: IdParams, querystring: ContextDocRepoQuery, body: ContextDocAttachmentSave } },
    async (req): Promise<AgentContextDocs> => {
      const { workspaceId } = await getContext(container, req);
      return container.contextDocs.setAgentDocs(workspaceId, req.params.id, req.query.repoId, req.body.paths);
    },
  );

  app.get(
    '/skills/:id/context-docs',
    { schema: { params: IdParams, querystring: ContextDocRepoQuery } },
    async (req): Promise<SkillContextDocs> => {
      const { workspaceId } = await getContext(container, req);
      return container.contextDocs.getSkillDocs(workspaceId, req.params.id, req.query.repoId);
    },
  );

  app.put(
    '/skills/:id/context-docs',
    { schema: { params: IdParams, querystring: ContextDocRepoQuery, body: ContextDocAttachmentSave } },
    async (req): Promise<SkillContextDocs> => {
      const { workspaceId } = await getContext(container, req);
      return container.contextDocs.setSkillDocs(workspaceId, req.params.id, req.query.repoId, req.body.paths);
    },
  );
}
