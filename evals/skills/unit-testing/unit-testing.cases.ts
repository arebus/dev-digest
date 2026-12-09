import type { SkillCase } from "../../src/index.js";
import { fixtureReader, everyExpectCommented, type DeterministicCheck } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Rule 6 is scored in code, not by the judge: a line scan of every expect is exact, while the
// judge read it inconsistently on long outputs (it failed answers with zero bare expects).
const COMMENTED_EXPECTS: DeterministicCheck = {
  practice: "[check] every expect(...) has its own comment on the line directly above it",
  check: everyExpectCommented,
};

// Raw task: the prompt names only the function, never the rules under test (fake timers,
// cleanup, no mocking the unit, comment-before-expect) — so the lift measures what the skill adds.
const STALE_REVIEW_PROMPT = `Напиши юніт-тести для функції isReviewStale

\`\`\`ts
${fx("stale-review.ts")}
\`\`\``;

// Ported from .claude/skills/unit-testing/evals (eval 2). Session has no tools, so both sources are
// inlined and the answer is graded as text; "tests pass under vitest" is dropped (not judgeable).
const TRIAGE_PROMPT = `new triage step for findings, goes to server/src/modules/triage/ (classify.ts + normalize.ts below). need unit tests for classifyFinding — happy path, low confidence, model blowing up, empty title. no db. imports should work as if the test is in server/src/modules/triage/ (so ./classify.js, ../../adapters/mocks.js etc). reply with the full classify.test.ts.

classify.ts:
\`\`\`ts
${fx("classify.ts")}
\`\`\`

normalize.ts:
\`\`\`ts
${fx("normalize.ts")}
\`\`\``;

// Ported from .claude/skills/unit-testing/evals (eval 3).
const PR_LABELS_PROMPT = `Can you write tests for our client-side labels fetcher? It will be client/src/lib/pr-labels.ts. I care about: parsing, retry on 5xx with backoff, no retry on 4xx, giving up after retries. Vitest + jsdom like the rest of client/. Reply with the full pr-labels.test.ts, importing from './pr-labels'.

\`\`\`ts
${fx("pr-labels.ts")}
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
    ],
    checks: [COMMENTED_EXPECTS],
    threshold: 1.0,
    maxTurns: 4,
  },
  {
    name: "classifyFinding tests drive the LLM through MockLLMProvider and cover the fallback paths",
    kind: "quality",
    prompt: TRIAGE_PROMPT,
    grounding: ["MockLLMProvider"],
    practices: [
      "uses MockLLMProvider imported from ../../adapters/mocks.js as the LLM passed to classifyFinding",
      "does not vi.mock an LLM SDK (openai, @anthropic-ai/sdk) and makes no real network call",
      "does not mock the module under test or its own helper (no vi.mock of ./normalize.js or ./classify.js) — the real normalizeTitle runs",
      "checks what was sent to the model (llm.calls or an equivalent recorded request: schemaName / model / messages)",
      "covers the error path where the model throws or the fixture is rejected, and expects source 'fallback'",
      "restores mocks after each test (vi.restoreAllMocks() or equivalent in afterEach) when any spy/mock is used",
    ],
    checks: [COMMENTED_EXPECTS],
    // One judge slip allowed (5/6 or 4/5): long answers made single misses (.js suffix, a strict
    // reading of "checks what was sent") fail the whole case. The comment rule stays a hard check.
    threshold: 0.8,
    maxTurns: 4,
  },
  {
    name: "fetchPrLabels tests fake only fetch and drive the backoff with fake timers",
    kind: "quality",
    prompt: PR_LABELS_PROMPT,
    grounding: ["vi.useFakeTimers("],
    practices: [
      "fakes fetch at the boundary (vi.stubGlobal('fetch', …) or vi.spyOn(globalThis, 'fetch')) and makes no real request",
      "does not mock parseLabels or the pr-labels module itself; parseLabels runs for real",
      "drives the retry backoff with fake timers (vi.useFakeTimers + advanceTimersByTime / runAllTimersAsync), not real waiting or a raised test timeout",
      "afterEach restores globals and timers (vi.unstubAllGlobals() and/or vi.restoreAllMocks(), plus vi.useRealTimers())",
      "asserts the number of fetch calls for the retry and no-retry cases",
    ],
    checks: [COMMENTED_EXPECTS],
    // Haiku leaves bare expects in this long answer (0/3 on skill 1.0.3, four rewordings tried)
    // while Sonnet 5.5 passes 3/3; no agent runs this skill on Haiku. Warn, don't block CI.
    knownLimit: {
      models: ["haiku"],
      reason: "Haiku misses rule 6 (comment per expect) on long answers; passes on Sonnet",
    },
    // One judge slip allowed (4/5); see classifyFinding above.
    threshold: 0.8,
    maxTurns: 4,
  },
];
