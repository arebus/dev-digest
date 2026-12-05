/** Pure derivations for the Overview tab. */
import type { ReviewRecord, RunSummary } from "@devdigest/shared";

export interface LatestCompletedReview {
  review: ReviewRecord;
  run: RunSummary;
  blockers: number;
}

/**
 * The newest review (reviews come newest-first) whose run finished with status
 * `done` and that has a verdict. Null when there is none.
 */
export function latestCompletedReview(
  reviews: ReviewRecord[] | undefined,
  runs: RunSummary[] | undefined,
): LatestCompletedReview | null {
  if (!reviews || !runs) return null;
  const done = new Map(runs.filter((r) => r.status === "done").map((r) => [r.run_id, r]));
  for (const review of reviews) {
    if (review.kind !== "review" || !review.verdict || !review.run_id) continue;
    const run = done.get(review.run_id);
    if (!run) continue;
    const blockers = review.findings.filter(
      (f) => f.severity === "CRITICAL" && !f.dismissed_at,
    ).length;
    return { review, run, blockers };
  }
  return null;
}
