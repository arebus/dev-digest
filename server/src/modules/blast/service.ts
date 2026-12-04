import type { BlastRadius } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import type { PullRow } from '../../db/rows.js';
import { NotFoundError } from '../../platform/errors.js';
import type { PinoLike } from '../../platform/run-logger.js';
import { toBlastRadius } from './helpers.js';
import type { BlastFacade } from './types.js';

/** The impact map of a PR, read from the repo-intel facade. No model call. */
export class BlastService implements BlastFacade {
  constructor(private container: Container) {}

  async getForPull(workspaceId: string, prId: string, logger?: PinoLike): Promise<BlastRadius> {
    const pull = await this.container.reviewRepo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const files = await this.changedFiles(pull);
    const result = await this.container.repoIntel.getBlastRadius(pull.repoId, files);
    const flagOff = this.container.config.repoIntelEnabled === false;
    const index = await this.container.repoIntel.getIndexState(pull.repoId);
    const blast = toBlastRadius(result, { flagOff, index });

    logger?.info(
      {
        prId,
        repoId: pull.repoId,
        files: files.length,
        // Only the persistent facade path answers without `degraded`.
        source: flagOff || result.degraded ? 'fallback' : 'persistent_index',
        degraded: blast.degraded,
        reason: blast.reason,
        symbols: blast.changed_symbols.length,
        callers: blast.downstream.reduce((n, d) => n + d.callers.length, 0),
      },
      'blast radius',
    );
    return blast;
  }

  /** Stored PR files; before the PR was ever opened, the clone's diff. */
  private async changedFiles(pull: PullRow): Promise<string[]> {
    const stored = await this.container.reviewRepo.getPrFiles(pull.id);
    if (stored.length > 0) return stored.map((f) => f.path);

    const repo = await this.container.reviewRepo.getRepo(pull.repoId);
    if (!repo) return [];
    try {
      const diff = await this.container.git.diff(
        { owner: repo.owner, name: repo.name },
        pull.base,
        pull.headSha,
      );
      return diff.files.map((f) => f.path);
    } catch {
      return [];
    }
  }
}
