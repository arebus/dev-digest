import { and, asc, eq, isNull, lte } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

export interface ReminderRecord {
  id: string;
  workspaceId: string;
  userId: string;
  pullId: string;
  dueAt: Date;
  sentAt: Date | null;
}

export class RemindersRepository {
  constructor(private readonly db: Db) {}

  async create(input: Omit<ReminderRecord, 'id' | 'sentAt'>): Promise<ReminderRecord> {
    const [row] = await this.db.insert(t.prReminders).values(input).returning();
    return row!;
  }

  async listForUser(workspaceId: string, userId: string): Promise<ReminderRecord[]> {
    return this.db
      .select()
      .from(t.prReminders)
      .where(and(eq(t.prReminders.workspaceId, workspaceId), eq(t.prReminders.userId, userId)))
      .orderBy(asc(t.prReminders.dueAt));
  }

  async markSent(id: string, at: Date): Promise<void> {
    await this.db.update(t.prReminders).set({ sentAt: at }).where(eq(t.prReminders.id, id));
  }

  async due(now: Date, limit: number): Promise<ReminderRecord[]> {
    return this.db
      .select()
      .from(t.prReminders)
      .where(and(isNull(t.prReminders.sentAt), lte(t.prReminders.dueAt, now)))
      .orderBy(asc(t.prReminders.dueAt))
      .limit(limit);
  }
}
