import type { PullLookup } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError } from '../../platform/errors.js';
import { PullsRepository } from './repository.js';

export class PullsService {
  private repo: PullsRepository;

  constructor(container: Container) {
    this.repo = new PullsRepository(container.db);
  }

  /**
   * Resolve `owner/name` + PR number to the imported rows. Reads only what is
   * persisted: no GitHub sync, no writes. `status` is the stored value.
   */
  async lookup(workspaceId: string, fullName: string, number: number): Promise<PullLookup> {
    const repoId = await this.repo.findRepoId(workspaceId, fullName);
    if (!repoId) throw new AppError('repo_not_found', `Repo ${fullName} not found`, 404);
    const pull = await this.repo.findPullByNumber(workspaceId, repoId, number);
    if (!pull) {
      throw new AppError('pr_not_found', `PR #${number} is not imported in ${fullName}`, 404);
    }
    return {
      repo_id: repoId,
      pr_id: pull.id,
      number: pull.number,
      title: pull.title,
      status: pull.status,
    };
  }
}
