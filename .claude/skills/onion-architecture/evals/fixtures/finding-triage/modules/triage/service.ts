import { ValidationError } from '../../platform/errors.js';
import type { TriageRepository } from './repository.js';
import type { TriageState } from './constants.js';
import { canTransition } from './helpers.js';

export class TriageService {
  constructor(private readonly repo: TriageRepository) {}

  async transition(workspaceId: string, userId: string, findingId: string, to: TriageState): Promise<TriageState> {
    const current = (await this.repo.get(workspaceId, findingId))?.state ?? 'open';
    if (!canTransition(current, to)) {
      throw new ValidationError(`cannot move a finding from ${current} to ${to}`);
    }
    await this.repo.setState(workspaceId, findingId, to);
    await this.repo.appendAudit(workspaceId, findingId, current, to, userId);
    return to;
  }
}
