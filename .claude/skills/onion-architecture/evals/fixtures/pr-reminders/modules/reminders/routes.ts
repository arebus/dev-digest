import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ValidationError } from '../../platform/errors.js';
import { getContext } from '../_shared/context.js';
import { RemindersRepository } from './repository.js';
import { RemindersService } from './service.js';
import { MAX_REMIND_HOURS } from './constants.js';

const CreateReminderBody = z.object({
  pull_id: z.string().uuid(),
  hours: z.number().int().positive(),
});

export default async function remindersRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const service = new RemindersService(new RemindersRepository(app.container.db), app.container);

  r.get('/reminders', async (req) => {
    const ctx = await getContext(app.container, req);
    return service.list(ctx.workspaceId, ctx.userId);
  });

  r.post('/reminders', { schema: { body: CreateReminderBody } }, async (req, reply) => {
    const ctx = await getContext(app.container, req);
    const existing = await service.list(ctx.workspaceId, ctx.userId);
    const pending = existing.filter((x) => x.sentAt === null);
    if (pending.length >= 10) throw new ValidationError('too many pending reminders');
    if (req.body.hours > MAX_REMIND_HOURS && ctx.role !== 'owner') {
      throw new ValidationError(`only workspace owners can set reminders beyond ${MAX_REMIND_HOURS}h`);
    }
    const reminder = await service.create(ctx.workspaceId, ctx.userId, req.body.pull_id, req.body.hours, new Date());
    return reply.code(201).send(reminder);
  });
}
