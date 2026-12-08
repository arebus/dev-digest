import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import * as t from '../../db/schema.js';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { BookmarksRepository } from './repository.js';
import { BookmarksService } from './service.js';
import { toBookmarkDto } from './helpers.js';

const CreateBookmarkBody = z.object({
  pull_id: z.string().uuid(),
  note: z.string().optional(),
});

export default async function bookmarksRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const service = new BookmarksService(new BookmarksRepository(app.container.db));

  r.get('/bookmarks', async (req) => {
    const ctx = await getContext(req);
    const rows = await app.container.db
      .select()
      .from(t.bookmarks)
      .where(and(eq(t.bookmarks.workspaceId, ctx.workspaceId), eq(t.bookmarks.userId, ctx.userId)))
      .orderBy(desc(t.bookmarks.createdAt));
    return rows.map(toBookmarkDto);
  });

  r.post('/bookmarks', { schema: { body: CreateBookmarkBody } }, async (req, reply) => {
    const ctx = await getContext(req);
    const bookmark = await service.create(
      { workspaceId: ctx.workspaceId, userId: ctx.userId, pullId: req.body.pull_id, note: req.body.note },
      reply,
    );
    if (bookmark) reply.code(201).send(bookmark);
  });

  r.delete('/bookmarks/:id', { schema: { params: IdParams } }, async (req, reply) => {
    const ctx = await getContext(req);
    await service.remove(ctx.workspaceId, ctx.userId, req.params.id);
    reply.code(204).send();
  });
}
