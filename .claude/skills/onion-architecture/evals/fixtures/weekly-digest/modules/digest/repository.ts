import { count, eq, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { DigestEntry } from '@devdigest/shared';
import type { DigestRepositoryPort } from './ports.js';

export class DigestRepository implements DigestRepositoryPort {
  constructor(private readonly db: Db) {}

  async entriesWhere(filter: SQL | undefined): Promise<DigestEntry[]> {
    const rows = await this.db
      .select({
        reviewId: t.reviews.id,
        repoName: t.repos.name,
        criticalFindings: count(t.findings.id),
      })
      .from(t.reviews)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.reviews.prId))
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .leftJoin(t.findings, eq(t.findings.reviewId, t.reviews.id))
      .where(filter)
      .groupBy(t.reviews.id, t.repos.name);
    return rows.map((r) => ({ reviewId: r.reviewId, repoName: r.repoName, criticalFindings: Number(r.criticalFindings) }));
  }
}
