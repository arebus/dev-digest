---
name: unit-testing
description: "Rules for writing hermetic unit and component tests (`*.test.ts`, `*.test.tsx`) in DevDigest client/ and server/: pin the clock, clean up after every test, fake only I/O boundaries, drive LLM code through the fake provider (`MockLLMProvider`), no snapshots of dynamic output, and a comment stating the expected behaviour before every assertion. Use whenever you write, fix or review an ordinary unit test, even if the user only says 'add a test', 'cover this', 'this test is flaky' or 'why does this test depend on the date'. Not for `*.it.test.ts` (real Postgres), e2e flows, query priority in React Testing Library (`react-testing-library`) or which ring to test (`onion-architecture`)."
metadata:
  version: 1.0.4
---

# Unit testing (`*.test.ts`)

Six rules for the ordinary unit and component tests in `client/` and `server/`. They are all about one thing: the result must not depend on when the test runs, which test ran before it, or a network call.

> **Non-negotiable — rule 6:** every single `expect` line has its own behaviour comment on the line directly above it: after the setup, never at the top of the test. Never let one comment stand for two or more `expect`s, however long the test file gets. Before you reply, run the final pass in the checklist.

**Scope:** `*.test.ts` and `*.test.tsx` only. Database-backed `*.it.test.ts` files and `e2e/` flows follow `TESTING.md`. Where this skill and an existing test in the repo disagree, follow the repo and point out the conflict.

## 1. Pin the clock

When the code under test reads the time (`Date.now()`, `new Date()`, timers, "N minutes ago", TTLs, timestamps in output), set the clock yourself:

```ts
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-15T12:00:00Z'));
});
```

- Build expected values from the same fixed instant, for example `created_at` 5 minutes before it gives `"5m ago"`. Never compare against the real "now".
- Use UTC ISO strings. A local date depends on the timezone of the machine running the test.
- Move time with `vi.advanceTimersByTime()` / `vi.runAllTimersAsync()`, not real waiting or `setTimeout` in the test.
- With React Testing Library (`findBy*`, `waitFor`), use `vi.useFakeTimers({ shouldAdvanceTime: true })`, because those helpers poll on real timers.

## 2. Clean up after every test

Each test starts from a clean state and leaves one behind:

```ts
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();   // when vi.stubGlobal('fetch', …) was used
  cleanup();               // client: React Testing Library
});
afterAll(async () => { await app.close(); }); // server: every buildApp()
```

- Create fixtures and mocks inside the test or in `beforeEach`. Never mutate a module-level object that another test reads.
- Tests must pass in any order and when run alone (`-t "<name>"`).
- Remove temp files or directories in `afterEach`.

## 3. Fake only the I/O boundaries

Replace only what leaves the process: network, LLM, GitHub, git, file system, the clock.

| Package | Boundary to fake | How |
|---|---|---|
| client | HTTP | `vi.stubGlobal('fetch', …)` or mock `src/lib/api.ts` |
| server | GitHub, git, LLM, embedder, secrets, auth | `server/src/adapters/mocks.ts` passed via `buildApp({ overrides })` / `ContainerOverrides` |
| server | another module's facade | a fake object implementing the facade (`repoIntel`, `prIntent`, `blast`, `contextDocs` overrides) |
| both | time | rule 1 |

- Never mock the module under test, its own helpers, or pure functions (parsers, mappers, zod schemas). Run the real code.
- Do not `vi.mock` an SDK (`openai`, `@anthropic-ai/sdk`, `@octokit/*`). Fake the port the code depends on.
- No real keys, no network, no Docker in a `*.test.ts`. A test that needs Postgres is an `*.it.test.ts`.

## 4. LLM through the fake provider

LLM calls go through `MockLLMProvider` from `server/src/adapters/mocks.ts`:

```ts
const llm = new MockLLMProvider('openai', {
  structured: { findings: [] },                 // fixture for completeStructured
  structuredBySchema: { ConventionExtraction: { … } }, // multi-step flows, keyed by schemaName
});
const app = await buildApp({ config, overrides: { llm: { openai: llm } } });
```

- The fixture is validated against the request's zod schema. If it fails, the fixture is wrong; do not loosen the schema.
- Check what was sent through `llm.calls` (method, model, schemaName, prompt parts), not through spies on internals.
- Token counts and cost are fixed in the mock (100 / 50 / 0.001). Do not assert them as if they were real.
- The client never talks to an LLM: fake the HTTP response the API would return.

## 5. No snapshots of dynamic output

Do not use `toMatchSnapshot()` / `toMatchInlineSnapshot()` for output that contains timestamps, ids (UUID, nanoid), durations, costs, token counts, LLM text, absolute paths or order taken from a `Set`, a `Map` or the file system.

- Assert specific fields instead: `expect(res.json().status).toBe('done')`, `toMatchObject({...})`, `expect.any(String)` for an id.
- Sort before you compare when the order is not part of the contract.
- Never run `vitest -u` to make a red test green.

## 6. A comment with the expected behaviour before every assertion

Every `expect` is preceded by a one-line comment saying what must hold and, where it is not obvious, why. It describes behaviour, not the code being called.

```ts
// a PR with no changed files gets an empty review, not an error
expect(res.statusCode).toBe(200);
// the model is not called when there is nothing to review
expect(llm.calls).toHaveLength(0);
```

- One comment per `expect`, written in the same language as the surrounding tests. This holds for a run of consecutive `expect`s too: a comment covers only the single `expect` on the next line, never the group below it.
- This applies to `it` blocks with a single `expect` too: the test name is not the comment. The comment goes inside the body, on the line directly above the `expect`.
- The comment belongs to the check, not to the test. When a test has setup (arrange) and an action (act), the comment goes after both, on the line directly above the `expect`, never at the top of the body. A blank line, a `const` or a `vi.*` call between the comment and the `expect` breaks the rule.
- For many similar inputs, prefer `it.each` with one commented `expect` over a block of near-identical assertions. The same placement applies inside the `it.each` body.

```ts
// Bad: one comment covering several checks
// invalid payloads → empty list
expect(parseLabels(null)).toEqual([]);
expect(parseLabels('x')).toEqual([]);

// Good: each expect has its own comment
// a null payload gives an empty list, not a throw
expect(parseLabels(null)).toEqual([]);
// a non-array payload is ignored
expect(parseLabels('x')).toEqual([]);

// Bad: the test name (or a comment above `it`) stands in for the comment
// null payload → empty list
it('returns empty array for null', () => {
  expect(parseLabels(null)).toEqual([]);
});

// Good: the comment is inside the body, directly above the expect
it('returns empty array for null', () => {
  // a null payload gives an empty list, not a throw
  expect(parseLabels(null)).toEqual([]);
});
```

With setup and an action, the comment sits between the action and the `expect`:

```ts
// Bad: the comment is at the top of the body, the setup pushes it away from the expect
it.each([{ daysOld: 6, stale: false }, { daysOld: 7, stale: true }])('open, $daysOld days old', ({ daysOld, stale }) => {
  // an open review becomes stale at exactly 7 days
  const review = openReview({ daysOld });

  expect(isReviewStale(review)).toBe(stale);
});

// Good: arrange, act, then the comment directly above the expect
it.each([{ daysOld: 6, stale: false }, { daysOld: 7, stale: true }])('open, $daysOld days old', ({ daysOld, stale }) => {
  const review = openReview({ daysOld });
  // an open review becomes stale at exactly 7 days
  expect(isReviewStale(review)).toBe(stale);
});

// Good: after a timer step, the comment still goes above the expect, not above the step
await vi.advanceTimersByTimeAsync(100);
// the first 5xx is retried once after the 100 ms backoff
expect(fetchMock).toHaveBeenCalledTimes(2);
```

- Bad: `// check status` or `// call toBe`. Good: `// unknown repo id → 404, not 500`.
- The test name gives the scenario; the comments give the expected result of each check.

## Keep the answer focused

- One behaviour per test, and do not check the same thing twice in different tests.
- Cover what was asked; add an edge case only when it tests a different branch of the code.
- Reply with the test file. Do not add a prose summary or a list of "key points" after the code unless the user asks for one.

## Checklist before you finish

- [ ] Time is fixed wherever the code reads it; no expected value depends on the real date.
- [ ] `afterEach` restores timers, mocks and globals; `app.close()` runs; the test passes alone.
- [ ] Only boundaries are faked; the module under test runs for real.
- [ ] LLM is `MockLLMProvider`; no SDK mock, no key, no network.
- [ ] No snapshot covers dynamic output.
- [ ] Every single `expect` has its own behaviour comment directly above it, including consecutive ones and those after setup or a timer step.
- [ ] No duplicated checks, and no prose summary after the code.

**Final pass (do this last, every time):** go through your test code from top to bottom and look at each `expect(` line. If the line directly above it is not a comment (for example, it is another `expect`, a blank line, a `const`, a `vi.*` call or other code), move the test's comment down to that line, or add one there. A test name or a comment above `it(` does not count, so a one-`expect` test still needs a comment inside its body. Only reply after every `expect` has passed this check.
