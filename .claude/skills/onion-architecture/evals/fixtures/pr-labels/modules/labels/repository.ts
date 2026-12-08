import { and, count, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { Container } from '../../platform/container.js';
import { NotFoundError, ValidationError } from '../../platform/errors.js';
import { MAX_LABELS_PER_PR } from './constants.js';

export type LabelRow = typeof t.prLabels.$inferSelect;

export class LabelsRepository {
  private readonly db: Db;

  constructor(private readonly container: Container) {
    this.db = container.db;
  }

  async listForPull(workspaceId: string, pullId: string): Promise<LabelRow[]> {
    return this.db
      .select()
      .from(t.prLabels)
      .where(and(eq(t.prLabels.workspaceId, workspaceId), eq(t.prLabels.pullId, pullId)));
  }

  async addLabel(workspaceId: string, pullId: string, name: string, color: string): Promise<LabelRow> {
    const [pull] = await this.db
      .select({ number: t.pullRequests.number, owner: t.repos.owner, repo: t.repos.name })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, pullId)))
      .limit(1);
    if (!pull) throw new NotFoundError('pull request not found');

    const remote = await this.container.github().getPullRequest({ owner: pull.owner, repo: pull.repo }, pull.number);
    if (remote.state !== 'open') throw new ValidationError('labels can only be added to open pull requests');

    const [{ n }] = await this.db
      .select({ n: count() })
      .from(t.prLabels)
      .where(and(eq(t.prLabels.workspaceId, workspaceId), eq(t.prLabels.pullId, pullId)));
    if (n >= MAX_LABELS_PER_PR) {
      throw new ValidationError(`a pull request can have at most ${MAX_LABELS_PER_PR} labels`);
    }

    const [row] = await this.db.insert(t.prLabels).values({ workspaceId, pullId, name, color }).returning();
    return row!;
  }

  async removeLabel(workspaceId: string, pullId: string, labelId: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.prLabels)
      .where(
        and(eq(t.prLabels.workspaceId, workspaceId), eq(t.prLabels.pullId, pullId), eq(t.prLabels.id, labelId)),
      )
      .returning({ id: t.prLabels.id });
    return rows.length > 0;
  }
}
