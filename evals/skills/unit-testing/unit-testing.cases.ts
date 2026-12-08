import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Raw task: the prompt names only the function, never the rules under test (fake timers,
// cleanup, no mocking the unit, comment-before-expect) — so the lift measures what the skill adds.
const STALE_REVIEW_PROMPT = `Напиши юніт-тести для функції isReviewStale

\`\`\`ts
${fx("stale-review.ts")}
\`\`\``;

export const cases: SkillCase[] = [
  {
    name: "isReviewStale tests pin the clock, restore it, and comment every assertion",
    kind: "quality",
    prompt: STALE_REVIEW_PROMPT,
    grounding: ["vi.useFakeTimers(", "vi.setSystemTime(", "vi.useRealTimers("],
    practices: [
      "calls vi.useFakeTimers() and pins a fixed date with vi.setSystemTime(...) (a concrete literal date, not the current time) before the tests compute ages",
      "restores the real clock with vi.useRealTimers() inside an afterEach hook",
      "does not mock, stub or spy on isReviewStale itself (no vi.mock of its module, no vi.fn/vi.spyOn replacing it) — the real function is called",
      "every expect(...) assertion is immediately preceded by a code comment stating the expected behaviour",
    ],
    threshold: 1.0,
    maxTurns: 4,
  },
];
