import { and, eq, gte } from 'drizzle-orm';
import * as t from '../../db/schema.js';
import type { WeeklyDigest } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import type { DigestRepositoryPort } from './ports.js';
import { DigestRepository } from './repository.js';
import { buildDigest, windowStart } from './domain/index.js';

export class DigestService {
  private _repo?: DigestRepositoryPort;

  constructor(private readonly container: Container) {}

  private get repo(): DigestRepositoryPort {
    return (this._repo ??= new DigestRepository(this.container.db));
  }

  async weekly(workspaceId: string, now: Date): Promise<WeeklyDigest> {
    const filter = and(
      eq(t.reviews.workspaceId, workspaceId),
      gte(t.reviews.createdAt, windowStart(now)),
      eq(t.findings.severity, 'CRITICAL'),
    );
    const entries = await this.repo.entriesWhere(filter);
    return buildDigest(entries, now);
  }
}
