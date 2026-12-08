import type { DigestEntry, WeeklyDigest } from '@devdigest/shared';
import { DIGEST_TOP_REPOS, DIGEST_WINDOW_DAYS } from './constants.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function windowStart(now: Date): Date {
  return new Date(now.getTime() - DIGEST_WINDOW_DAYS * DAY_MS);
}

export function buildDigest(entries: DigestEntry[], now: Date): WeeklyDigest {
  const byRepo = new Map<string, DigestEntry[]>();
  for (const e of entries) byRepo.set(e.repoName, [...(byRepo.get(e.repoName) ?? []), e]);
  const repos = [...byRepo.entries()]
    .map(([repoName, items]) => ({
      repoName,
      reviews: items.length,
      criticalFindings: items.reduce((n, i) => n + i.criticalFindings, 0),
    }))
    .sort((a, b) => b.criticalFindings - a.criticalFindings || b.reviews - a.reviews)
    .slice(0, DIGEST_TOP_REPOS);
  return { from: windowStart(now).toISOString(), to: now.toISOString(), repos };
}
