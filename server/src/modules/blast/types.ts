/**
 * Blast radius facade — the single interface other modules code against
 * (`container.blast`).
 */
import type { BlastRadius } from '@devdigest/shared';
import type { PinoLike } from '../../platform/run-logger.js';

export interface BlastFacade {
  /** The PR's impact map (workspace-checked). Never calls a model. */
  getForPull(workspaceId: string, prId: string, logger?: PinoLike): Promise<BlastRadius>;
}
