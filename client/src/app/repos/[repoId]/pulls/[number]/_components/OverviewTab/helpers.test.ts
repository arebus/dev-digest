import { describe, it, expect } from "vitest";
import type { ReviewRecord, RunSummary } from "@devdigest/shared";
import { latestCompletedReview } from "./helpers";

const review = (over: Partial<ReviewRecord>): ReviewRecord => ({
  id: "r",
  pr_id: "p",
  agent_id: "a",
  run_id: "run1",
  kind: "review",
  verdict: "request_changes",
  summary: "s",
  score: 50,
  model: null,
  created_at: "2026-01-01T00:00:00Z",
  findings: [],
  ...over,
});
const run = (id: string, status: string): RunSummary =>
  ({ run_id: id, status, cost_usd: null, tokens_in: 1, tokens_out: 2 }) as RunSummary;
const finding = (sev: string, dismissed: string | null) =>
  ({ id: Math.random().toString(), severity: sev, dismissed_at: dismissed }) as never;

describe("latestCompletedReview", () => {
  it("is null without data or without a done run", () => {
    expect(latestCompletedReview(undefined, undefined)).toBeNull();
    expect(latestCompletedReview([review({})], [run("run1", "failed")])).toBeNull();
  });
  it("picks the newest review whose run is done and counts undismissed criticals", () => {
    const newest = review({ id: "new", run_id: "run2" });
    const older = review({
      id: "old",
      run_id: "run1",
      findings: [finding("CRITICAL", null), finding("CRITICAL", "x"), finding("WARNING", null)],
    });
    const res = latestCompletedReview([newest, older], [run("run1", "done"), run("run2", "running")]);
    expect(res?.review.id).toBe("old");
    expect(res?.blockers).toBe(1);
    expect(res?.run.run_id).toBe("run1");
  });
});
