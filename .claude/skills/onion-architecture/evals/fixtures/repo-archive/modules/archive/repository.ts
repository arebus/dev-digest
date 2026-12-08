import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

export interface ArchiveRecord {
  reviewId: string;
  archivedAt: Date;
}

export class ArchiveRepository {
  constructor(private readonly db: Db) {}

  async markArchived(workspaceId: string, reviewId: string): Promise<void> {
    await this.db.insert(t.reviewArchives).values({ workspaceId, reviewId }).onConflictDoNothing();
  }

  async find(workspaceId: string, reviewId: string): Promise<ArchiveRecord | undefined> {
    const [row] = await this.db
      .select({ reviewId: t.reviewArchives.reviewId, archivedAt: t.reviewArchives.archivedAt })
      .from(t.reviewArchives)
      .where(and(eq(t.reviewArchives.workspaceId, workspaceId), eq(t.reviewArchives.reviewId, reviewId)))
      .limit(1);
    return row;
  }
}
