import type { CiFailOn, Severity } from '@devdigest/shared';
import { logger } from '../../platform/logger.js';

const RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };

export function conclusionFor(severities: Severity[], failOn: CiFailOn): 'success' | 'failure' | 'neutral' {
  if (failOn === 'never') return 'neutral';
  const threshold = failOn === 'critical' ? RANK.CRITICAL : RANK.WARNING;
  const worst = Math.max(0, ...severities.map((s) => RANK[s]));
  const result = worst >= threshold ? 'failure' : 'success';
  logger.debug({ worst, threshold, result }, 'check conclusion computed');
  return result;
}
