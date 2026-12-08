---
name: unit-testing
description: "Rules for writing hermetic unit and component tests (`*.test.ts`, `*.test.tsx`) in DevDigest client/ and server/: pin the clock, clean up after every test, fake only I/O boundaries, drive LLM code through the fake provider (`MockLLMProvider`), no snapshots of dynamic output, and a comment stating the expected behaviour before every assertion. Use whenever you write, fix or review an ordinary unit test, even if the user only says 'add a test', 'cover this', 'this test is flaky' or 'why does this test depend on the date'. Not for `*.it.test.ts` (real Postgres), e2e flows, query priority in React Testing Library (`react-testing-library`) or which ring to test (`onion-architecture`)."
metadata:
  version: 1.0.0
---

# Unit testing (`*.test.ts`)

Six rules for the ordinary unit and component tests in `client/` and `server/`. They are all about one thing: the result must not depend on when the test runs, which test ran before it, or a network call.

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

- One comment per `expect`, written in the same language as the surrounding tests.
- Bad: `// check status` or `// call toBe`. Good: `// unknown repo id → 404, not 500`.
- The test name gives the scenario; the comments give the expected result of each check.

## Checklist before you finish

- [ ] Time is fixed wherever the code reads it; no expected value depends on the real date.
- [ ] `afterEach` restores timers, mocks and globals; `app.close()` runs; the test passes alone.
- [ ] Only boundaries are faked; the module under test runs for real.
- [ ] LLM is `MockLLMProvider`; no SDK mock, no key, no network.
- [ ] No snapshot covers dynamic output.
- [ ] Every `expect` has a behaviour comment above it.
