import type { Reminder } from '@devdigest/shared';
import type { ReminderRecord } from './repository.js';

export function dueAt(now: Date, hours: number): Date {
  return new Date(now.getTime() + hours * 60 * 60 * 1000);
}

export function reminderText(prTitle: string, briefSummary: string | null): string {
  return briefSummary ? `Reminder: ${prTitle}\n${briefSummary}` : `Reminder: ${prTitle}`;
}

export function toReminderDto(r: ReminderRecord): Reminder {
  return { id: r.id, pullId: r.pullId, dueAt: r.dueAt.toISOString(), sentAt: r.sentAt?.toISOString() ?? null };
}
