import { and, eq, gt } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

export type SnoozeRow = typeof t.prSnoozes.$inferSelect;

export class SnoozeRepository {
  constructor(private readonly db: Db) {}

  async upsert(workspaceId: string, userId: string, pullId: string, until: Date): Promise<SnoozeRow> {
    const [row] = await this.db
      .insert(t.prSnoozes)
      .values({ workspaceId, userId, pullId, until })
      .onConflictDoUpdate({ target: [t.prSnoozes.userId, t.prSnoozes.pullId], set: { until } })
      .returning();
    return row!;
  }

  async listActive(workspaceId: string, userId: string, now: Date): Promise<SnoozeRow[]> {
    return this.db
      .select()
      .from(t.prSnoozes)
      .where(
        and(eq(t.prSnoozes.workspaceId, workspaceId), eq(t.prSnoozes.userId, userId), gt(t.prSnoozes.until, now)),
      );
  }

  async remove(workspaceId: string, userId: string, pullId: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.prSnoozes)
      .where(
        and(eq(t.prSnoozes.workspaceId, workspaceId), eq(t.prSnoozes.userId, userId), eq(t.prSnoozes.pullId, pullId)),
      )
      .returning({ id: t.prSnoozes.id });
    return rows.length > 0;
  }
}
