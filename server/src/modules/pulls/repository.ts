import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

/**
 * Pulls data-access for the PR lookup (read-only, workspace-scoped). The other
 * `/pulls` routes still query inline in `routes.ts`.
 */
export class PullsRepository {
  constructor(private db: Db) {}

  /** `fullName` is `owner/name`, matched case-insensitively (GitHub semantics). */
  async findRepoId(workspaceId: string, fullName: string): Promise<string | undefined> {
    const [row] = await this.db
      .select({ id: t.repos.id })
      .from(t.repos)
      .where(
        and(
          eq(t.repos.workspaceId, workspaceId),
          eq(sql`lower(${t.repos.fullName})`, fullName.toLowerCase()),
        ),
      )
      .limit(1);
    return row?.id;
  }

  async findPullByNumber(
    workspaceId: string,
    repoId: string,
    number: number,
  ): Promise<{ id: string; number: number; title: string; status: string } | undefined> {
    const [row] = await this.db
      .select({
        id: t.pullRequests.id,
        number: t.pullRequests.number,
        title: t.pullRequests.title,
        status: t.pullRequests.status,
      })
      .from(t.pullRequests)
      .where(
        and(
          eq(t.pullRequests.workspaceId, workspaceId),
          eq(t.pullRequests.repoId, repoId),
          eq(t.pullRequests.number, number),
        ),
      );
    return row;
  }
}
