/* Shared fixtures for the Onboarding Tour tests. */
import type { OnboardingReadiness, OnboardingTour } from "@devdigest/shared";

export const READINESS: OnboardingReadiness = {
  cloned: true,
  index_status: "full",
  files_indexed: 12450,
  index_sha: "idx1234567890",
  stale: false,
  model: { provider: "openai", model: "gpt-test" },
};

export const TOUR: OnboardingTour = {
  mode: "full",
  status_reasons: [],
  generated_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  commit_sha: "commit9876543",
  index_sha: "idx1234567890",
  files_indexed: 12450,
  model: { provider: "openai", model: "gpt-test" },
  architecture: { body: "**payments-api** is a service.", diagram: "flowchart TD\n A[src/server.ts] --> B[db]", note: null },
  critical_paths: {
    items: [
      { path: "src/server.ts", reason: "App bootstrap" },
      { path: "src/some/very/deeply/nested/folder/structure/with/a/long/path/file.ts", reason: "" },
    ],
    note: null,
  },
  run_steps: { items: [{ command: "pnpm install" }, { command: "pnpm dev" }], note: null },
  reading_path: { items: [{ path: "src/server.ts", why: "See the lifecycle" }], note: null },
  first_tasks: {
    items: [{ title: "Fix a typo", why: "Easy warmup", files: ["src/server.ts"], difficulty: "easy" }],
    note: null,
  },
};
