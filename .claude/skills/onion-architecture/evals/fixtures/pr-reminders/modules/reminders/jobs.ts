import { and, eq, isNull, lte } from 'drizzle-orm';
import * as t from '../../db/schema.js';
import type { Container } from '../../platform/container.js';
import { DISPATCH_BATCH, REMINDER_JOB } from './constants.js';
import { reminderText } from './helpers.js';

export function registerReminderJobs(container: Container) {
  container.jobs.register(REMINDER_JOB, async () => {
    const now = new Date();
    const due = await container.db
      .select({
        id: t.prReminders.id,
        userId: t.prReminders.userId,
        title: t.pullRequests.title,
      })
      .from(t.prReminders)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prReminders.pullId))
      .where(and(isNull(t.prReminders.sentAt), lte(t.prReminders.dueAt, now)))
      .limit(DISPATCH_BATCH);

    for (const r of due) {
      await container.notifier().send(r.userId, reminderText(r.title, null));
      await container.db.update(t.prReminders).set({ sentAt: now }).where(eq(t.prReminders.id, r.id));
    }
  });
}
