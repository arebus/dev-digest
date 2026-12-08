import type { FastifyReply } from 'fastify';
import type { Bookmark } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import type { BookmarksRepository } from './repository.js';
import { canAddBookmark, normalizeNote, toBookmarkDto } from './helpers.js';

export interface CreateBookmarkInput {
  workspaceId: string;
  userId: string;
  pullId: string;
  note?: string;
}

export class BookmarksService {
  constructor(private readonly repo: BookmarksRepository) {}

  async create(input: CreateBookmarkInput, reply: FastifyReply): Promise<Bookmark | undefined> {
    const existing = await this.repo.findByPull(input.workspaceId, input.userId, input.pullId);
    if (existing) {
      reply.code(409).send({ error: { code: 'bookmark_exists', message: 'PR is already bookmarked' } });
      return undefined;
    }
    const current = await this.repo.countForUser(input.workspaceId, input.userId);
    if (!canAddBookmark(current)) {
      reply.code(422).send({ error: { code: 'bookmark_limit', message: 'Bookmark limit reached' } });
      return undefined;
    }
    const row = await this.repo.insert({
      workspaceId: input.workspaceId,
      userId: input.userId,
      pullId: input.pullId,
      note: normalizeNote(input.note),
    });
    return toBookmarkDto(row);
  }

  async remove(workspaceId: string, userId: string, id: string): Promise<void> {
    const removed = await this.repo.remove(workspaceId, userId, id);
    if (!removed) throw new NotFoundError('bookmark not found');
  }
}
