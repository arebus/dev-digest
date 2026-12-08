import { z } from 'zod';
import { NotFoundError } from '../../platform/errors.js';
import type { SnoozeRepository, SnoozeRow } from './repository.js';
import { isActive, snoozeUntil } from './helpers.js';
import { MAX_SNOOZE_DAYS } from './constants.js';

const SnoozeInput = z.object({
  pullId: z.string().uuid(),
  hours: z.number().int().positive().max(MAX_SNOOZE_DAYS * 24).optional(),
});

export class SnoozeService {
  constructor(private readonly repo: SnoozeRepository) {}

  async snooze(workspaceId: string, userId: string, input: unknown): Promise<SnoozeRow> {
    const { pullId, hours } = SnoozeInput.parse(input);
    return this.repo.upsert(workspaceId, userId, pullId, snoozeUntil(hours));
  }

  async listActive(workspaceId: string, userId: string): Promise<SnoozeRow[]> {
    const rows = await this.repo.listActive(workspaceId, userId, new Date());
    return rows.filter(isActive);
  }

  async unsnooze(workspaceId: string, userId: string, pullId: string): Promise<void> {
    const removed = await this.repo.remove(workspaceId, userId, pullId);
    if (!removed) throw new NotFoundError('snooze not found');
  }
}
