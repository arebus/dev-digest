import type { Reminder } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { NotFoundError } from '../../platform/errors.js';
import { BriefService } from '../brief/service.js';
import type { RemindersRepository } from './repository.js';
import { dueAt, reminderText, toReminderDto } from './helpers.js';

export class RemindersService {
  constructor(
    private readonly repo: RemindersRepository,
    private readonly container: Container,
  ) {}

  async create(workspaceId: string, userId: string, pullId: string, hours: number, now: Date): Promise<Reminder> {
    const pull = await this.container.reviewRepo.getPull(workspaceId, pullId);
    if (!pull) throw new NotFoundError('pull request not found');
    const row = await this.repo.create({ workspaceId, userId, pullId, dueAt: dueAt(now, hours) });
    return toReminderDto(row);
  }

  async list(workspaceId: string, userId: string): Promise<Reminder[]> {
    return (await this.repo.listForUser(workspaceId, userId)).map(toReminderDto);
  }

  async composeText(workspaceId: string, pullId: string): Promise<string> {
    const pull = await this.container.reviewRepo.getPull(workspaceId, pullId);
    if (!pull) throw new NotFoundError('pull request not found');
    const brief = await new BriefService(this.container).getBrief(workspaceId, pullId);
    return reminderText(pull.title, brief?.summary ?? null);
  }
}
