import type { PrLabel } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import type { LabelsRepository } from './repository.js';
import { normalizeLabelName, toLabelDto } from './helpers.js';

export class LabelsService {
  constructor(private readonly repo: LabelsRepository) {}

  async list(workspaceId: string, pullId: string): Promise<PrLabel[]> {
    const rows = await this.repo.listForPull(workspaceId, pullId);
    return rows.map(toLabelDto);
  }

  async add(workspaceId: string, pullId: string, name: string, color: string): Promise<PrLabel> {
    const row = await this.repo.addLabel(workspaceId, pullId, normalizeLabelName(name), color);
    return toLabelDto(row);
  }

  async remove(workspaceId: string, pullId: string, labelId: string): Promise<void> {
    const removed = await this.repo.removeLabel(workspaceId, pullId, labelId);
    if (!removed) throw new NotFoundError('label not found');
  }
}
