import { and, count, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

export type BookmarkRow = typeof t.bookmarks.$inferSelect;

export interface InsertBookmark {
  workspaceId: string;
  userId: string;
  pullId: string;
  note: string | null;
}

export class BookmarksRepository {
  constructor(private readonly db: Db) {}

  async countForUser(workspaceId: string, userId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(t.bookmarks)
      .where(and(eq(t.bookmarks.workspaceId, workspaceId), eq(t.bookmarks.userId, userId)));
    return row?.n ?? 0;
  }

  async findByPull(workspaceId: string, userId: string, pullId: string): Promise<BookmarkRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.bookmarks)
      .where(
        and(
          eq(t.bookmarks.workspaceId, workspaceId),
          eq(t.bookmarks.userId, userId),
          eq(t.bookmarks.pullId, pullId),
        ),
      )
      .limit(1);
    return row;
  }

  async insert(input: InsertBookmark): Promise<BookmarkRow> {
    const [row] = await this.db.insert(t.bookmarks).values(input).returning();
    return row!;
  }

  async remove(workspaceId: string, userId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.bookmarks)
      .where(
        and(eq(t.bookmarks.workspaceId, workspaceId), eq(t.bookmarks.userId, userId), eq(t.bookmarks.id, id)),
      )
      .returning({ id: t.bookmarks.id });
    return rows.length > 0;
  }

  async listForUser(workspaceId: string, userId: string): Promise<BookmarkRow[]> {
    return this.db
      .select()
      .from(t.bookmarks)
      .where(and(eq(t.bookmarks.workspaceId, workspaceId), eq(t.bookmarks.userId, userId)))
      .orderBy(desc(t.bookmarks.createdAt));
  }
}
