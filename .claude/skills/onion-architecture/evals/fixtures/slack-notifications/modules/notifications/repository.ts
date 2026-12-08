import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

export interface NotificationSettings {
  enabled: boolean;
  channel: string | null;
}

export class NotificationsRepository {
  constructor(private readonly db: Db) {}

  async getSettings(workspaceId: string, repoId: string): Promise<NotificationSettings | undefined> {
    const [row] = await this.db
      .select({ enabled: t.notificationSettings.enabled, channel: t.notificationSettings.channel })
      .from(t.notificationSettings)
      .where(and(eq(t.notificationSettings.workspaceId, workspaceId), eq(t.notificationSettings.repoId, repoId)))
      .limit(1);
    return row;
  }

  async recordSent(workspaceId: string, reviewId: string, channel: string): Promise<void> {
    await this.db.insert(t.notificationLog).values({ workspaceId, reviewId, channel });
  }
}
