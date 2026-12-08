import type { S3Archiver } from '../../adapters/archive/s3.js';
import type { ReviewRepository } from '../reviews/repository.js';
import { NotFoundError } from '../../platform/errors.js';
import type { ArchiveRepository } from './repository.js';
import { archiveKey, encodeReview } from './helpers.js';

export class ArchiveService {
  constructor(
    private readonly repo: ArchiveRepository,
    private readonly reviews: ReviewRepository,
    private readonly store: () => Promise<S3Archiver>,
  ) {}

  async archive(workspaceId: string, reviewId: string): Promise<void> {
    const review = await this.reviews.getReviewInWorkspace(workspaceId, reviewId);
    if (!review) throw new NotFoundError('review not found');
    const findings = await this.reviews.findingsForReview(reviewId);
    const store = await this.store();
    await store.put(archiveKey(workspaceId, reviewId), encodeReview(review, findings));
    await this.repo.markArchived(workspaceId, reviewId);
  }

  async downloadUrl(workspaceId: string, reviewId: string): Promise<string> {
    const record = await this.repo.find(workspaceId, reviewId);
    if (!record) throw new NotFoundError('review is not archived');
    const store = await this.store();
    try {
      await store.get(archiveKey(workspaceId, reviewId));
    } catch (err) {
      if ((err as { name?: string }).name === 'NoSuchKey') throw new NotFoundError('archive object missing');
      throw err;
    }
    return store.presignDownload(archiveKey(workspaceId, reviewId));
  }
}
