import { WebClient } from '@slack/web-api';
import type { Container } from '../../platform/container.js';
import { ExternalServiceError, NotFoundError } from '../../platform/errors.js';
import { ReviewRepository } from '../reviews/repository/review.repo.js';
import { NotificationsRepository } from './repository.js';
import { formatSummary } from './helpers.js';
import { DEFAULT_CHANNEL } from './constants.js';

export class NotificationsService {
  private readonly repo: NotificationsRepository;
  private readonly reviews: ReviewRepository;
  private readonly slack: WebClient;

  constructor(container: Container) {
    this.repo = new NotificationsRepository(container.db);
    this.reviews = new ReviewRepository(container.db);
    this.slack = new WebClient(process.env.SLACK_BOT_TOKEN);
  }

  async notifyReviewFinished(workspaceId: string, repoId: string, reviewId: string): Promise<boolean> {
    const settings = await this.repo.getSettings(workspaceId, repoId);
    if (!settings?.enabled) return false;

    const review = await this.reviews.getReview(workspaceId, reviewId);
    if (!review) throw new NotFoundError('review not found');
    const findings = await this.reviews.listFindings(workspaceId, reviewId);

    const channel = settings.channel ?? DEFAULT_CHANNEL;
    const text = formatSummary(review, findings, review.prTitle);
    try {
      await this.slack.chat.postMessage({ channel, text });
    } catch (err) {
      throw new ExternalServiceError(`slack post failed: ${(err as Error).message}`);
    }
    await this.repo.recordSent(workspaceId, reviewId, channel);
    return true;
  }
}
