# Implementation Plan: Onboarding Tour

## Requirements source
`specs/2026-12-03-onboarding-tour.md` (SPEC-2026-12-03-onboarding-tour, Status: draft, 46 ACs, Modules: client, server). Design: `specs/2026-12-03-onboarding-tour.design.md`. User answers to the REVIEW: `mode: multi`; Q1 (b), Q2 (a), Q3 (a), Q4 (a); R1, R2, R3 and R4 accepted.

## Requirements
Quotes are from the spec unless the origin says otherwise. "…" marks an elision, not a paraphrase.

| REQ | Statement (quoted) | Origin | Check |
|---|---|---|---|
| REQ-01 | AC-01 "build a tour, store it as that repository's only tour when AC-12 allows, and return the resulting stored tour together with the outcome of this attempt" | source | service unit + route inject |
| REQ-02 | AC-02 "repository id is not a uuid … 422; … not in the caller's workspace … 404" | source | inject (GET and POST) |
| REQ-03 | AC-03 "no clone … 409 `repo_not_ready` and leave any stored tour unchanged" | source | service unit (repo save spy not called) |
| REQ-04 | AC-04 "a generation for the same repository is already in progress … 409 `generation_in_progress` without starting a second one" | source | service unit (two concurrent calls, LLM resolves late) |
| REQ-05 | AC-05 "at most 5 generation requests per minute per client and answer 429 beyond that" | source | inject ×6 |
| REQ-06 | AC-06 "return the stored tour (or none) together with the repository's readiness: whether it is cloned, the index status, the number of indexed files, the current index sha, and whether the stored tour is stale" | source | inject + service unit |
| REQ-07 | AC-07 "stale when the repository's current `lastIndexedSha` is non-empty and differs from the index sha stored with the tour" | source | helper unit |
| REQ-08 | AC-08 "its mode …, its status reasons, the generation time, the clone commit sha at generation, the index sha at generation (empty when there was no index), the number of indexed files, and the model used (none for a skeleton)" | source | contract unit + it |
| REQ-09 | AC-09 "Critical paths files from the repository's top-ranked files (at most 8) and the Guided reading path files from the repository's dependency chains, de-duplicated in chain order (at most 10), without asking the LLM which files to include" | source | helper unit |
| REQ-10 | AC-10 "in `full` mode … the architecture prose (markdown), an optional mermaid diagram, one reason per critical path, one 'why read this' line per reading-path file, up to 10 run commands and 3–5 first tasks, each task with a title, a one-line why, 1–3 files and a difficulty of `easy` or `medium`" | source | LLM-schema unit + service unit |
| REQ-11 | AC-11 "drop every LLM-supplied file path that does not exist as a regular file inside the clone at the tour's commit, … drop a first task left with no valid file, and … drop a reason or 'why' line whose path is not in the server-chosen list" | source | helper unit |
| REQ-12 | AC-12 "a `full` result always replaces the stored tour; a `skeleton` result replaces a stored `skeleton` tour or fills an empty slot, but … never replace a stored `full` tour" | source | it |
| REQ-13 | AC-13 "a `skeleton` result was not stored because a `full` tour exists … return the stored `full` tour with an attempt outcome of `skeleton` and the attempt's status reasons" | source | service unit + it |
| REQ-14 | AC-14 "repo-intel is disabled, the repository has no index (`lastIndexedSha` empty), or the index status is `partial`, `failed` or `degraded` … `skeleton` tour without calling the LLM and record the reason as `flag_off`, `index_missing`, `index_partial` or `index_failed`" | source | helper unit + service unit (LLM spy not called) |
| REQ-15 | AC-15 "no LLM key or provider is configured …, the LLM call fails or times out, or its output does not parse … `skeleton` … `llm_not_configured`, `llm_failed` or `llm_invalid_output`" | source | service unit |
| REQ-16 | AC-16 "skeleton … only from deterministic sources: top-ranked files and dependency chains where the index has them, the top-level folders and detected manifests for the architecture section (no diagram), run commands derived from lockfiles, manifest scripts, compose files and `.env.example`, and an empty First tasks section" | source | helper unit (fixture file map) + service unit (temp clone) |
| REQ-17 | AC-17 "every section that ends up with no content a note that says why … instead of omitting the section" | source | helper unit |
| REQ-18 | AC-18 "keep a mermaid diagram only if it is at most 4,000 characters, begins with `flowchart` or `graph`, and contains no code fence" | source | helper unit |
| REQ-19 | AC-19 "run commands that are a single line of at most 200 characters, and … cap critical paths at 8, run commands at 10, reading-path files at 10 and first tasks at 5" | source | helper unit |
| REQ-20 | AC-20 "send repository file text to the LLM only inside untrusted blocks with the injection guard appended to the system prompt, and … never place repository text in a prompt-log preview" | source | helper unit (messages) + service unit (PromptLog previews) |
| REQ-21 | AC-21 "always write the tour's prose in English …, offer no language choice, and keep code identifiers, paths, package names and commands verbatim" | source | helper unit (rendered template contains English, no `{{`) |
| REQ-22 | AC-22 "'Onboarding Tour' item in the sidebar Workspace group between Pull Requests and Project Context that opens `/repos/<repoId>/tour` …, with the breadcrumb `<owner>/<repo> > Onboarding Tour`" | source | client test |
| REQ-23 | AC-23 "highlight the 'Onboarding Tour' sidebar item on the tour route and … not highlight it on the add-repository screen `/onboarding`" | source | helper unit (`activeKeyFor`) |
| REQ-24 | AC-24 "no repository is active … a prompt to select a repository" | source | client test |
| REQ-25 | AC-25 "no stored tour … empty state with a 'Generate tour' button that names the model in use, and … not start a generation on page open" | source | client test (no POST on mount) |
| REQ-26 | AC-26 "no clone … 'repository not cloned yet' empty state with the generate action disabled" | source | client test |
| REQ-27 | AC-27 "header 'Onboarding for <repo name>' and the subtitle 'Generated from index of N files at <short sha> · generated X ago'" | source | client test |
| REQ-28 | AC-28 "'ON THIS PAGE' list with the five section anchors, keep it visible while scrolling and highlight the section currently in view" | source | client test (IntersectionObserver stub) |
| REQ-29 | AC-29 "five sections as collapsible cards in the order of AC-28, all expanded on page load" | source | client test |
| REQ-30 | AC-30 "architecture prose as markdown without raw HTML, scripts or remote images" | source | client test |
| REQ-31 | AC-31 "mermaid diagram on the client with mermaid's strict security level and no HTML labels" | source | component test (`initialize` args) |
| REQ-32 | AC-32 "diagram fails to parse or render … source in a code block with a note …, and … keep the rest of the page working" | source | component test |
| REQ-33 | AC-33 "clicks a diagram node whose label exactly equals a file path shown elsewhere in the tour … open that file as in AC-34" | source | component + view test |
| REQ-34 | AC-34 "clicks Open … open in a new tab the GitHub blob of that path at the tour's commit sha" | source | client test (href, `target=_blank`) |
| REQ-35 | AC-35 "each run command as plain monospace text with its number and a copy button, and … 'Copied' for about 2 seconds" | source | client test (fake timers, clipboard stub) |
| REQ-36 | AC-36 "reading path as a numbered list of paths with their 'why' lines, and first tasks as rows with title, why, difficulty tag and their files" | source | client test |
| REQ-37 | AC-37 "shorten long paths in the middle and show the full path in a tooltip" | source | client test (`title`) |
| REQ-38 | AC-38 "clicks Regenerate … keep the current tour visible with a progress indicator until the request finishes, then show the returned tour" | source | client test |
| REQ-39 | AC-39 "generation request fails (409, 429, network or server error) … inline error naming the cause and keep the current tour" | source | client test |
| REQ-40 | AC-40 "shown tour is in `skeleton` mode … banner that says the tour is a skeleton built without the model or index and names every status reason, and, for an index reason, … offer a Resync action" | source | client test |
| REQ-41 | AC-41 "last generation attempt returned a `skeleton` outcome while a `full` tour was kept … notice that the regeneration fell back, with its reasons, and that the previous tour from X ago is shown" | source | client test |
| REQ-42 | AC-42 "stored tour is stale … banner 'Index has moved since this tour was generated (<old short sha> → <new short sha>)' with a Regenerate action" | source | client test |
| REQ-43 | AC-43 "'Copy link' in the Share split button … copy the tour page URL, including the anchor of the section in view" | source | client test |
| REQ-44 | AC-44 "'Copy as Markdown' or 'Download Markdown' … one Markdown document with the five sections, the diagram as a fenced `mermaid` block, the commit sha and generation time" | source | helper unit + client test |
| REQ-45 | AC-45 "tour is loading … loading state; … loading fails … error with a retry action" | source | client test |
| REQ-46 | AC-46 "the note of every section without content (AC-17) inside that section's card" | source | client test |
| REQ-47 | NFR "A full generation finishes within 90 s … for a repository with 10,000 indexed files; a skeleton generation within 5 s." | source | review (LLM timeout constant < 90 s; no recursive walk on the generate path) |
| REQ-48 | NFR "`GET /repos/:id/onboarding` responds within 300 ms (stored row plus index state; no LLM, no file walk)." | source | review (GET path reads DB + `getIndexState` + settings only) |
| REQ-49 | NFR "The LLM input is bounded: the repo map at its default budget plus at most 8 key-file excerpts of at most 2,000 tokens each." | source | helper unit |
| REQ-50 | NFR "The diagram is asked to have at most 12 nodes (prompt rule only…)." | source | review of the prompt |
| REQ-51 | NFR "Tests are hermetic: LLM, git and repo-intel are mocked (`adapters/mocks.ts`); DB-backed tests are `*.it.test.ts`; the client mocks `fetch` and `mermaid`." | source | review |
| REQ-52 | NFR "All user-facing strings live in `client/messages/en/*.json`." Exception (Q1): the section `note` text is server-authored English and rendered verbatim. | source + Q1 | review |
| REQ-53 | NFR "Generation logs the outcome, mode, reasons and item counts, never file text." | source | service unit (logger spy) |
| REQ-54 | "the SERVER writes the English note sentence … Keep the note strings as named constants in one server file" | Q1 | review: all note strings in `server/src/modules/onboarding/constants.ts` |
| REQ-55 | "index_sha, fall back to commit_sha when empty; Open links always use commit_sha" (AC-27 subtitle sha) | Q2 | client helper unit |
| REQ-56 | "add `model: { provider, model }` to readiness, resolved on the server via resolveFeatureModel(..., 'onboarding')" | Q3 | contract unit + service unit |
| REQ-57 | "Resync only for index_missing, index_partial, index_failed; flag_off shows the reason text only" | Q4 | client test |
| REQ-58 | "extend existing MermaidDiagram incl. htmlLabels:false, code-block fallback, node click via SVG text delegation; no mermaid install and no Track: main step" | R1 | component test; `client/package.json` unchanged |
| REQ-59 | "containedFileExists + listContainedDir in platform/contained-read.ts" | R2 | unit (`server/test/contained-read.test.ts`) |
| REQ-60 | "existence check on server-chosen paths too" | R3 | helper + service unit (a ranked path missing from the clone is not shown) |
| REQ-61 | "server drops diagrams containing `click `, `href` or `<`" | R4 | helper unit |

## Non-goals
- NON-01 Automatic generation on page open or after an index refresh.
- NON-02 Tour history or versions.
- NON-03 An in-app file viewer.
- NON-04 Publishing or hosting a shared tour.
- NON-05 GitHub issues as first tasks.
- NON-06 Executing any run command from DevDigest.
- NON-07 Editing the tour text by hand.
- NON-08 Background jobs or SSE progress for generation.
- NON-09 A language setting or language selector.
- NON-10 An MCP tool for the tour (the `mcp/` package is unchanged).
- NON-11 A clone or index for the seeded demo repository.

## Execution mode
multi (`/sdd-run`).

## Context used
- `CLAUDE.md` (root), `server/CLAUDE.md`, `client/CLAUDE.md`; root, server and client `INSIGHTS.md`; precedent `specs/2026-12-03-project-context.plan.md`.
- Server INSIGHTS that matter:
  - `INJECTION_GUARD` is only appended by `assemblePrompt`. A standalone `completeStructured` must append it and wrap file text with `wrapUntrusted` (pattern: `modules/conventions/helpers.ts` `buildExtractionMessages`).
  - `OpenRouterProvider.completeStructured` ignores `timeoutMs`: wrap the call in `withTimeout` (`platform/resilience.ts`).
  - `PromptLog` previews accept only trusted labels. Only the `system_template` preview is used here.
  - A 429 comes back with error code `internal_error`, so clients key on the HTTP status.
  - `repoIntel.getBlastRadius` reports a `partial` index with `degraded: false`, so read `getIndexState`. Index status `full` does not mean current: compare `lastIndexedSha`.
  - `POST /repos/:id/refresh` does not advance the clone; `POST /repos/:id/resync` does.
  - `checks.sh` boundaries fail on old violations once a file is edited. All new routes go in the new `modules/onboarding/routes.ts`; no existing routes file is edited.
  - Real keys leak into `.it` tests: run them with `HOME=<empty dir>`.
- Client INSIGHTS that matter:
  - `@testing-library/user-event` is not installed: use `fireEvent`.
  - A query-level `retry` function overrides the test client: retry only network errors and treat HTTP errors as final.
  - Runtime imports of `@devdigest/shared` work through the existing `webpack.resolve.extensionAlias` in `client/next.config.mjs`. The plan needs only type imports.
  - After adding a route, `.next/types` can lag; re-run `tsc`.
  - `@devdigest/ui` `Tabs`/`Icon` quirks: the `Icon` map has no `Download`/`Map`. Use existing names only (`vendor/ui/icons.tsx`).
- Code that differs from the brief (the code wins):
  - `mermaid@11.17.2` is already in `client/package.json` and `client/pnpm-lock.yaml`, and it is installed. `client/src/components/mermaid-diagram/MermaidDiagram.tsx` exists with no consumer (R1).
  - `client/messages/en/onboarding.json` already exists with old tour keys (`title`, `sections`, `regenerate`, …) and no consumer (no `useTranslations("onboarding")` in `src/`). It is rewritten.
  - `getIndexState` ignores the repo-intel flag. `flag_off` comes from `container.config.repoIntelEnabled`. A never-indexed repo is synthesized as `status: 'degraded'` with `lastIndexedSha: ''`, so the empty sha is checked first (→ `index_missing`).
  - Facade naming: `getCriticalPaths` returns dependency chains, which feed the Guided reading path. The Critical paths section comes from `getTopFilesByRank`. Chain roots are not junk-filtered (`modules/repo-intel/service.ts`); this is left as is.
  - `PromptLog`'s `feature` union is `'review' | 'intent' | 'conventions'` (`platform/prompt-log.ts`); it needs `'onboarding'`.
  - Provider schema-validation failures throw a plain `Error`/`ExternalServiceError` whose message contains "failed schema validation" (`adapters/llm/openai.ts`, `reviewer-core/src/llm/openrouter.ts`). A missing key throws `ConfigError` from `container.llm()`.
  - `activeKeyFor` maps `includes("/onboarding")` to `onboarding-tour` (`components/app-shell/helpers.ts`). `NAV` has no tour item yet (`vendor/ui/nav.ts`).
- Contract drift: in `contracts/knowledge.ts` the Onboarding block is identical in both copies. The copies differ elsewhere: the server also has `AgentVersionConfig`/`AgentVersion`, and the `Provider`/`CiFailOn` comments differ. Only the Onboarding block is replaced, identically in both copies, and the rest is left alone. Both `index.ts` files `export * from './contracts/knowledge.js'`. Only their header comment mentions `Onboarding`.

## Affected modules
| Package | Path | New / modify | Reuse |
|---|---|---|---|
| shared (both copies) | `{server,client}/src/vendor/shared/contracts/knowledge.ts` | modify (replace the Onboarding block) | `Provider` enum in the same file |
| shared (both) | `{server,client}/src/vendor/shared/index.ts` | modify (header comment only) | — |
| server | `server/src/platform/contained-read.ts` | modify (add `containedFileExists`, `listContainedDir`) | realpath containment of `readContainedFile` |
| server | `server/src/platform/prompt-log.ts` | modify (`feature` adds `'onboarding'`) | — |
| server | `server/src/prompts/onboarding.system.md` | modify (rewrite for the typed output) | grounding + mermaid rules already in it |
| server | `server/src/modules/onboarding/{constants,helpers,repository,service,routes}.ts` | new | `wrapUntrusted`, `INJECTION_GUARD`, `describeSection` (`platform/prompt.ts`); `loadPromptTemplate`, `renderTemplate` (`platform/prompts.ts`); `resolveFeatureModel` (`modules/settings/feature-models.ts`); `readContainedFile`; `withTimeout`; `PromptLog`, `loadKnownSecrets`; `getContext`, `IdParams`; `AppError`, `NotFoundError`, `ConfigError`; `container.reposRepo`, `container.repoIntel`, `container.git`, `container.llm`, `container.tokenizer` |
| server | `server/src/modules/index.ts` | modify (register `onboarding`) | — |
| server | `server/src/db/schema/context.ts` (`onboarding` table) | unchanged (no migration) | `onboarding` table |
| client | `client/src/vendor/ui/nav.ts` | modify (WORKSPACE item) | — |
| client | `client/src/components/app-shell/helpers.ts` | modify (`activeKeyFor`) | — |
| client | `client/src/components/mermaid-diagram/MermaidDiagram.tsx` (+ new `MermaidDiagram.test.tsx`) | modify | existing lazy `import("mermaid")` + `parse` |
| client | `client/src/lib/hooks/onboarding.ts`, `client/src/lib/hooks/index.ts` | new / modify | `api` (`lib/api.ts`, `ApiError.status`), `useResyncRepoIntel` (`lib/hooks/repo-intel.ts`) |
| client | `client/src/app/repos/[repoId]/tour/page.tsx` + `_components/OnboardingTourView/**` | new | `AppShell`, `useActiveRepo` (`lib/repo-context`), `Markdown` (`@devdigest/ui`), `githubBlobUrl` (`lib/github-urls.ts`), `shortenPath`, `relativeAgo` (`lib/context-docs.ts`), `MermaidDiagram` |
| client | `client/messages/en/onboarding.json` | rewrite | — |

## Contracts
All schemas are written identically in `server/src/vendor/shared/contracts/knowledge.ts` and `client/src/vendor/shared/contracts/knowledge.ts`. They replace `OnboardingLink`, `OnboardingSection` and `Onboarding`. Compare the two files before and after editing.

**`knowledge.ts`, Onboarding** (REQ-08, REQ-10, REQ-56)
- `OnboardingMode = z.enum(['full','skeleton'])`
- `OnboardingStatusReason = z.enum(['flag_off','index_missing','index_partial','index_failed','llm_not_configured','llm_failed','llm_invalid_output'])`
- `OnboardingModelRef = z.object({ provider: Provider, model: z.string() })`
- `OnboardingNote = z.string().nullable()`: English sentence written by the server, or null (REQ-54).
- `OnboardingArchitecture = { body: z.string() /* markdown */, diagram: z.string().nullable() /* mermaid */, note: OnboardingNote }`
- `OnboardingCriticalPath = { path: z.string(), reason: z.string() }`. The reason is `''` when the LLM gave none or in skeleton mode.
- `OnboardingRunStep = { command: z.string() }`
- `OnboardingReadingStep = { path: z.string(), why: z.string() }`. `why` is `''` when there is none.
- `OnboardingFirstTask = { title: z.string(), why: z.string(), files: z.array(z.string()).min(1).max(3), difficulty: z.enum(['easy','medium']) }`
- `OnboardingTour = { mode, status_reasons: z.array(OnboardingStatusReason), generated_at: z.string() /* ISO */, commit_sha: z.string(), index_sha: z.string() /* '' when no index */, files_indexed: z.number().int(), model: OnboardingModelRef.nullable(), architecture: OnboardingArchitecture, critical_paths: { items: z.array(OnboardingCriticalPath).max(8), note }, run_steps: { items: z.array(OnboardingRunStep).max(10), note }, reading_path: { items: z.array(OnboardingReadingStep).max(10), note }, first_tasks: { items: z.array(OnboardingFirstTask).max(5), note } }`
- `OnboardingIndexStatus = z.enum(['full','partial','degraded','failed'])`
- `OnboardingReadiness = { cloned: z.boolean(), index_status: OnboardingIndexStatus, files_indexed: z.number().int(), index_sha: z.string(), stale: z.boolean(), model: OnboardingModelRef }`. `model` is the model a generation would use now (Q3).
- `OnboardingTourResponse = { tour: OnboardingTour.nullable(), readiness: OnboardingReadiness }`
- `OnboardingGenerateResponse = { tour: OnboardingTour, attempt: { outcome: OnboardingMode, status_reasons: z.array(OnboardingStatusReason) } }`
- Export each schema with its `z.infer` type.

**HTTP API** (new plugin `modules/onboarding`)

| Method | Path | Params / body | Response | Errors |
|---|---|---|---|---|
| GET | `/repos/:id/onboarding` | `IdParams`, no body | `OnboardingTourResponse` | 422 non-uuid, 404 foreign or unknown repo |
| POST | `/repos/:id/onboarding/generate` | `IdParams`, no body | `OnboardingGenerateResponse` | 422, 404, 409 `repo_not_ready`, 409 `generation_in_progress`, 429 (code `internal_error`; key on status) |

Rate limit on POST: `config: { rateLimit: { max: 5, timeWindow: '1 minute' } }`. The global plugin keys by client IP (`app.ts`). The client's Resync uses the existing `POST /repos/:id/resync` (202).

**DB**: no change. Use the existing `onboarding` table (`repo_id` PK → repos cascade, `json` jsonb, `generated_at`). `json` holds the whole `OnboardingTour`, and `generated_at` mirrors `tour.generated_at`. No migration.

## Skills for implementation
| Skill | Rules that apply | Steps |
|---|---|---|
| zod | Export schema + `z.infer` type with the same name. Define bounds in the schema. Parse once at the edge (routes). Use `safeParse` for stored jsonb (an unparseable stored row → treated as no tour) and for the LLM output. The LLM schema is module-local, not a wire contract, and uses `.nullable()` instead of `.optional()`, because OpenAI strict json_schema requires every key. | C1, C2, S3, S4 |
| onion-architecture | Routes only translate: zod `params`, `getContext`, one service call, no rules. `service.ts` imports no `drizzle-orm`, `db/schema` or `fastify`. `helpers.ts` is pure: no `Container`, I/O, `process.env` or clock (pass `now`). Only `repository.ts` knows the `onboarding`/`repos` tables and returns `OnboardingTour` plus plain fields, not `$inferSelect` rows. Errors are `AppError` subclasses, and the status mapping stays in `app.ts`. Every query is workspace-scoped (join `repos.workspace_id`). Other modules only through the container (`repoIntel`, `reposRepo`, `git`, `llm`, `tokenizer`) or the exported `resolveFeatureModel` (as conventions does). Platform file I/O stays in `platform/`. Do not add a container getter or a `ports.ts` (one consumer: right-size). Test each ring at its level. | S1–S6 |
| fastify-best-practices | One plugin in its own file, registered in `modules/index.ts`. zod `params` on both routes. Per-route `config.rateLimit` on the expensive POST. | S6 |
| drizzle-orm-patterns | Conditional upsert in one statement: `insert … onConflictDoUpdate({ target: onboarding.repoId, set, where })`, so AC-12 is atomic without a service-side transaction. Read jsonb with a typed select. | S4 |
| frontend-ui-architecture | `page.tsx` is thin. Route-private UI goes in `app/repos/[repoId]/tour/_components/OnboardingTourView/` with `_components/<Name>/{Name.tsx,index.ts}` per section. Pure logic goes in `OnboardingTourView/helpers.ts`, fixed values in `constants.ts`. `MermaidDiagram` stays in `src/components/` (shared). Data only through `src/lib/hooks/onboarding.ts`. Types from `@devdigest/shared`. Strings in `messages/en/onboarding.json` (except the server `note`, REQ-52/Q1). `@/` imports via `index.ts`. No sibling-route imports: reuse `shortenPath`/`relativeAgo` from `@/lib/context-docs`. | K1–K5 |
| react-best-practices | Derive banners, the subtitle sha, staleness and the attempt notice during render (no `useState` + `useEffect` sync). Keep the last attempt from `mutation.data`, not a copy in state. The active anchor comes from one IntersectionObserver effect with cleanup. The "Copied" timer is cleared on unmount. Each card's collapse state stays local to the card. | K2–K5 |
| next-best-practices | `"use client"` on the interactive view and on `MermaidDiagram`. mermaid only through dynamic `import()` inside the effect (client-only, no SSR). The page reads params via `useActiveRepo`/`useParams` only. | K2, K3 |
| react-testing-library | Test user flows: render → `fireEvent` → assert visible text or roles. Mock only `fetch`, plus `vi.mock("mermaid")`. Stub `navigator.clipboard`, `IntersectionObserver` and `URL.createObjectURL`. Use fake timers for "Copied". | K1–K5 |
| typescript-expert | No `any`. Types are inferred from the zod schemas. Discriminate API errors by `ApiError.status`. | S3, K1 |

## Steps

**Contract track (wave 0)**
1. **C1 Tour contracts.** Replace the Onboarding block in both `knowledge.ts` copies with the schemas in Contracts. Update the header comment in both `index.ts` files (`Onboarding` → `OnboardingTour`).
   - REQ: 06, 08, 10, 13, 56
   - Skills: zod
   - Depends on: none · Track: contract
2. **C2 Contract tests.** New file `server/test/onboarding-contracts.test.ts`. Cover:
   - a full tour and a skeleton tour (`model: null`, `index_sha: ''`) parse;
   - `first_tasks.items[].files` with 0 or 4 entries is rejected;
   - `critical_paths.items` with 9 entries is rejected;
   - an unknown status reason is rejected;
   - `OnboardingTourResponse` with `tour: null` parses;
   - `readiness.model` is required.
   - Depends on: 1 · Track: contract

**Server track (wave 1)**
3. **S1 Platform I/O.** In `platform/contained-read.ts` add:
   - `containedFileExists(cloneRoot, rel): Promise<boolean>`: same input guards and realpath containment as `readContainedFile`; true only when `stat().isFile()`; no read, no size cap.
   - `listContainedDir(cloneRoot, rel = ''): Promise<{ name: string; kind: 'file' | 'dir' }[]>`: non-recursive `readdir` with file types; skips symlinks and `.git`; containment-checked; `[]` on any error; sorted by name.

   In `platform/prompt-log.ts` add `'onboarding'` to `feature`.
   - REQ: 11, 16, 59, 60
   - Tests: extend `server/test/contained-read.test.ts` (temp dir):
     - a file → true; a dir → false; a missing file → false;
     - a symlink escaping the root → false; a file over 2 MB → true;
     - list skips a symlink and `.git`, and sorts.
   - Skills: onion-architecture
   - Track: server
4. **S2 Prompt.** Rewrite `server/src/prompts/onboarding.system.md` for the typed output.
   - Remove `{{sections}}`, `links` and `routes_and_apis`.
   - Describe the fields of the LLM schema (S3).
   - Rules:
     - reasons and whys only for the listed `CRITICAL_FILES`/`READING_FILES`;
     - first-task files only from paths present in the input;
     - 3–5 tasks, difficulty easy|medium;
     - ≤ 10 single-line commands;
     - one `flowchart`/`graph` diagram of ≤ 12 nodes, no fences, no `click`, no HTML, no quotes-free labels with punctuation (keep the existing quoting rule);
     - markdown only, no HTML.
   - Keep the SECURITY paragraph and the verbatim-identifiers rule. Keep `Write all prose in {{language}}`; the service always passes `English`.
   - REQ: 10, 20, 21, 50
   - Track: server
5. **S3 Constants + pure helpers.**

   `modules/onboarding/constants.ts`:
   - Caps: `MAX_CRITICAL_PATHS = 8`, `MAX_READING_PATH = 10`, `MAX_RUN_STEPS = 10`, `MAX_FIRST_TASKS = 5`, `MIN_FIRST_TASKS = 3`, `MAX_TASK_FILES = 3`, `MAX_DIAGRAM_CHARS = 4000`, `MAX_COMMAND_CHARS = 200`, `MAX_EXCERPTS = 8`, `MAX_EXCERPT_TOKENS = 2000`.
   - `LLM_TIMEOUT_MS = 75_000` (< 90 s, REQ-47); `PROMPT = 'onboarding.system.md'`; `SCHEMA_NAME = 'onboarding_tour'`; `TOUR_LANGUAGE = 'English'`.
   - `README_NAMES`, `MANIFESTS` (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`, `build.gradle`, `Gemfile`, `composer.json`).
   - `LOCKFILE_INSTALL` map (`pnpm-lock.yaml`→`pnpm install`, `package-lock.json`→`npm ci`, `yarn.lock`→`yarn install`, `bun.lockb`→`bun install`, `poetry.lock`→`poetry install`, `uv.lock`→`uv sync`, `Cargo.lock`→`cargo build`, `go.sum`→`go mod download`).
   - `COMPOSE_FILES` (`docker-compose.yml|yaml`, `compose.yml|yaml`), `ENV_EXAMPLE = '.env.example'`, `SCRIPT_ORDER = ['dev','start','build','test']`.
   - `SECTION_NOTES`, the single home of every note sentence (REQ-54, Q1), e.g. `needsIndex: 'Needs the repository index — resync the repository, then regenerate.'`, `needsModel: 'Needs the model — configure the Onboarding Tour model and its API key, then regenerate.'`, `noManifests: 'No manifest, lockfile, compose file or .env.example found at the repository root.'`, `noValidItems: 'The model returned no item that passed the file checks.'`.

   `modules/onboarding/helpers.ts` (pure):
   - `OnboardingLlmOutput` (local zod): `{ architecture_markdown: string, diagram: string|null, critical_path_reasons: {path, reason}[], reading_path_whys: {path, why}[], run_commands: string[], first_tasks: {title, why, files: string[], difficulty: 'easy'|'medium'}[] }`. No caps in the schema; capping is done in code so that overlong output is not an `llm_invalid_output`.
   - `indexReason(flagOn: boolean, state: { status; lastIndexedSha }): OnboardingStatusReason | null`, checked in this order: flag → empty sha → `partial` → `failed`/`degraded` → null (REQ-14).
   - `isStale(currentSha: string, tourIndexSha: string): boolean` (REQ-07).
   - `chooseCriticalPaths(ranked: string[], exists: ReadonlySet<string>)`: filter by `exists`, first 8 (REQ-09, REQ-60).
   - `chooseReadingPath(chains: string[][], exists)`: flatten in chain order, dedupe, filter, first 10.
   - `sanitizeDiagram(src: string|null): string|null`: trim; null when it is empty, longer than 4000, contains a backtick fence, does not start with `flowchart`/`graph`, or contains `click `, `href` or `<` (REQ-18, REQ-61).
   - `sanitizeCommands(cmds: string[]): {command}[]`: trim; drop anything with `\n`/`\r` or longer than 200; dedupe; first 10 (REQ-19).
   - `groundLlmOutput(out, chosen: { critical: string[]; reading: string[] }, existing: ReadonlySet<string>)`:
     - reasons and whys attach only to chosen paths; the first one wins (REQ-11);
     - task files are filtered by `existing` and capped at 3; tasks left with no file are dropped; first 5 tasks.
     - Returns the four sections plus counts of dropped items.
   - `collectLlmPaths(out): string[]`: every path in the output, so the service can check existence before grounding.
   - `buildSkeletonSections(input: { critical: string[]; reading: string[]; topLevel: {name, kind}[]; manifests: string[]; files: Record<string,string> /* root key files */; indexReason: …|null; llmReason: …|null })`:
     - architecture body: markdown bullets of the top-level folders and detected manifests, `diagram: null`;
     - run steps from `deriveRunCommands(files)`: lockfile install command, then `cp .env.example .env` when present, then `docker compose up -d` when a compose file exists, then `<pm> run <script>` for `package.json` scripts in `SCRIPT_ORDER` (the package manager is picked from the lockfile, `npm` by default), then capped and sanitized;
     - empty first tasks (REQ-16).
   - `applyNotes(sections, ctx: { mode; indexUsable: boolean })`: sets a `SECTION_NOTES` sentence on every empty section and null otherwise.
     - Critical/reading empty and the index is not usable → `needsIndex`.
     - First tasks empty in skeleton → `needsModel`.
     - Run steps empty → `noManifests`.
     - Architecture body empty → `needsModel`.
     - Empty in full mode after grounding → `noValidItems` (REQ-17).
   - `buildTourMessages(template: string, input: { repoMap: string; critical: string[]; reading: string[]; topLevel: string[]; excerpts: {path, text}[] })`:
     - system = `${template}\n\n${INJECTION_GUARD}`;
     - user = the lists of chosen paths, the repo map and each excerpt each in `wrapUntrusted(...)`. Labels: `repo-map` and `file-N` (paths never in labels); path lists are also inside an untrusted block, since they are repo-derived (REQ-20).
   - `describeTourSections(...)`: content-free `describeSection` metadata, as in conventions.
   - `classifyLlmError(err): 'llm_not_configured'|'llm_invalid_output'|'llm_failed'`: `ConfigError` → not configured; message matches `/schema validation/i` → invalid output; else failed (REQ-15).
   - REQ: 07, 09, 10, 11, 14–21, 49, 54, 60, 61
   - Tests: `server/test/onboarding-helpers.test.ts`. Cover:
     - `indexReason` for each status, the empty sha with status `degraded` → `index_missing`, and flag off;
     - stale true/false/empty current sha;
     - critical cap 8 and missing-path filter;
     - reading dedupe across chains, cap 10;
     - every diagram rejection rule (fence, `graph`/`flowchart` start, 4001 chars, `click `, `href`, `<`);
     - multi-line and 201-char commands dropped;
     - grounding: an invented path dropped, a reason for an unchosen path dropped, a task with all files invalid dropped, more than 5 tasks capped;
     - skeleton from a pnpm + compose + `.env.example` fixture gives commands in order and empty tasks with a note;
     - every empty section carries a `SECTION_NOTES` value;
     - messages: system ends with `INJECTION_GUARD`, a README containing `</untrusted>` stays inside one block, at most 8 excerpts;
     - the rendered template contains `English` and no `{{`;
     - `classifyLlmError` mapping.
   - Skills: onion-architecture (domain ring), zod
   - Depends on: 3 (types only) · Track: server
6. **S4 Repository.** `modules/onboarding/repository.ts`, class `OnboardingRepository(db)`:
   - `find(workspaceId, repoId): Promise<OnboardingTour | null>`: join `repos` on `workspace_id`, `OnboardingTour.safeParse(json)`; an invalid row → null.
   - `saveRespectingFull(repoId, tour): Promise<{ stored: OnboardingTour; replaced: boolean }>`: one `insert … onConflictDoUpdate` whose `where` is `excluded.json->>'mode' = 'full' OR onboarding.json->>'mode' = 'skeleton'`, setting `json` and `generated_at`. Then read the row back (REQ-12). `replaced` is false when the stored row is unchanged.
   - Tests: `server/test/onboarding.it.test.ts` (imports `test/helpers/pg.ts`). Cover:
     - an empty slot + skeleton → stored;
     - skeleton over skeleton → replaced;
     - full over skeleton → replaced;
     - full over full → replaced;
     - skeleton over full → not replaced and the full tour is returned;
     - a foreign workspace → `find` null;
     - repo delete cascades.
   - REQ: 01, 08, 12, 13
   - Skills: drizzle-orm-patterns, onion-architecture
   - Depends on: 1 · Track: server
7. **S5 Service.** `modules/onboarding/service.ts`, `OnboardingService(container)`. It holds `private readonly inFlight = new Set<string>()` and creates `OnboardingRepository` lazily (the conventions pattern).
   - **`get(workspaceId, repoId)`** (REQ-06, REQ-48, REQ-56):
     - `reposRepo.getById` → `NotFoundError`;
     - `cloned = !!repo.clonePath`;
     - `state = repoIntel.getIndexState(repoId)`; `tour = repo.find(...)`; `model = resolveFeatureModel(container, workspaceId, 'onboarding')`;
     - readiness `{ cloned, index_status: state.status, files_indexed: state.filesIndexed, index_sha: state.lastIndexedSha, stale: tour ? isStale(state.lastIndexedSha, tour.index_sha) : false, model }`.
     - No file I/O and no LLM.
   - **`generate(workspaceId, repoId, logger)`**:
     1. Repo 404. No `clonePath`, or `listContainedDir(clonePath)` empty and the path not a directory → `AppError('repo_not_ready', …, 409)` before anything else (REQ-03).
     2. `inFlight.has(repoId)` → `AppError('generation_in_progress', …, 409)`. Add it; release in `finally` (REQ-04).
     3. `commitSha = await git.currentHead({ owner, name })`; an error → `repo_not_ready` 409.
     4. `state = getIndexState`; `idxReason = indexReason(config.repoIntelEnabled, state)`.
     5. `ranked = getTopFilesByRank(repoId, MAX_CRITICAL_PATHS * 2)`; `chains = getCriticalPaths(repoId)`. Existence set from `containedFileExists` over the union of candidates (REQ-60). Then `chooseCriticalPaths` / `chooseReadingPath`.
     6. `topLevel = listContainedDir(clonePath)`. Read the root README, manifests, lockfile names, compose and `.env.example` with `readContainedFile` (only names present in `topLevel`).
     7. If `idxReason` is set → skeleton with `[idxReason]`, no LLM (REQ-14).
     8. Otherwise:
        - `choice = resolveFeatureModel(…,'onboarding')`; `llm = await container.llm(choice.provider)` (a `ConfigError` → `llm_not_configured`).
        - `repoMap = getRepoMap(repoId)` at the default budget.
        - Excerpts: README + manifests + top critical files, max 8, each cut to ≤ 2000 tokens with `container.tokenizer.count`. Binary search on the char prefix (REQ-49).
        - `template = renderTemplate(loadPromptTemplate(PROMPT), { language: TOUR_LANGUAGE })`.
        - PromptLog (`feature: 'onboarding'`): previews only `{ label: 'system_template', text: template }`; details hold paths and counts only (REQ-20).
        - `withTimeout(llm.completeStructured({ model, schema: OnboardingLlmOutput, schemaName: SCHEMA_NAME, messages, temperature: 0, timeoutMs: LLM_TIMEOUT_MS }), LLM_TIMEOUT_MS)`. Any error → skeleton with `[classifyLlmError(err)]` (REQ-15).
        - On success: `containedFileExists` over `collectLlmPaths`, then `groundLlmOutput`, `sanitizeDiagram`, `sanitizeCommands` → full.
     9. Build the tour:
        - `mode`, `status_reasons`, `generated_at = new Date().toISOString()`, `commit_sha`;
        - `index_sha = state.lastIndexedSha`, `files_indexed = state.filesIndexed`;
        - `model` = choice for full, null for skeleton;
        - `applyNotes`.
     10. `{ stored } = repo.saveRespectingFull(...)`. Return `{ tour: stored, attempt: { outcome: mode, status_reasons } }` (REQ-01, REQ-13).
     11. One `logger.info` with `{ repoId, outcome, mode, reasons, counts: { critical, reading, run, tasks, dropped } }`, never text (REQ-53).
   - Tests: `server/test/onboarding-service.test.ts`, hermetic. Use a temp-dir clone, `ContainerOverrides` with a fake `repoIntel`, `MockGitClient`, an `llm.openrouter` `MockLLMProvider` (from `adapters/mocks.ts`) or a throwing stub, and a stub tokenizer. Inject a fake repository (constructor param or subclass) so no DB is needed. Cover:
     - no clone → 409, save not called;
     - a concurrent second call → 409 `generation_in_progress`; the lock is released after an error;
     - flag off / empty sha / partial / failed → skeleton, LLM not called, correct reason;
     - missing key (`ConfigError`) / throw / timeout / schema error → the three LLM reasons;
     - full happy path: an invented path and a reason for an unchosen file dropped; a diagram with `click` dropped; `model` set;
     - a ranked path absent from the clone is not shown;
     - skeleton while a full tour is stored → returns the stored full + attempt skeleton;
     - PromptLog previews contain no README text (spy);
     - the log line has counts and no file text;
     - `get` readiness: stale computation, `model` from settings override and default, `tour: null`.
   - REQ: 01, 03, 04, 06, 08–17, 20, 21, 47–49, 53, 56, 60
   - Skills: onion-architecture, typescript-expert
   - Depends on: 3, 4, 5, 6 · Track: server
8. **S6 Routes + registration.** `modules/onboarding/routes.ts` (its own plugin) creates one `OnboardingService(app.container)` per app, so the lock is shared by every request. Routes:
   - `GET /repos/:id/onboarding` with `{ schema: { params: IdParams } }`;
   - `POST /repos/:id/onboarding/generate` with `{ schema: { params: IdParams }, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }`.

   Each route makes one `getContext` call and one service call. Register `onboarding` in `modules/index.ts`.
   - Tests: `server/test/onboarding-routes.test.ts` (`app.inject`; the service paths are driven through container overrides; a repo row is needed, so if the app needs the DB, name it `onboarding-routes.it.test.ts`). Cover:
     - a non-uuid → 422 on both routes;
     - an unknown repo → 404;
     - the 6th POST within a minute → 429;
     - a 409 envelope carries the code `repo_not_ready`.
   - REQ: 02, 03, 05, 06
   - Skills: fastify-best-practices, onion-architecture
   - Depends on: 7 · Track: server

**Client track (wave 1)**
9. **K1 Data layer, nav, active key.**
   - `client/src/lib/hooks/onboarding.ts`:
     - `useOnboardingTour(repoId)`: key `['onboarding', repoId]`, `enabled` only for a real id (not `"_"`), retry only non-`ApiError` failures (client INSIGHTS).
     - `useGenerateOnboardingTour(repoId)`: POST; `onSuccess` sets `['onboarding', repoId]` → `{ ...prev, tour: data.tour }` and invalidates the same key (fresh readiness/stale).
     - `useResyncForTour(repoId)`: wraps `useResyncRepoIntel(repoId)`, then invalidates `['onboarding', repoId]`.
     - Export them from `lib/hooks/index.ts`.
   - `vendor/ui/nav.ts`: WORKSPACE becomes `pulls`, `{ key: "onboarding-tour", label: "Onboarding Tour", icon: "Workflow", href: "/repos/:repoId/tour" }`, `context`.
   - `components/app-shell/helpers.ts` `activeKeyFor`: replace the `/onboarding` rule with `/^\/repos\/[^/]+\/tour(\/|$)/` → `onboarding-tour`, placed before the `/context` rule.
   - Tests:
     - `client/src/components/app-shell/helpers.test.ts` (new or extended): `/repos/x/tour` → `onboarding-tour`; `/onboarding` is not `onboarding-tour`; `/repos/x/context` is unchanged.
     - `client/src/lib/hooks/onboarding.test.ts`: the generate success updates the cached tour; a 409 is not retried.
   - REQ: 22, 23, 38, 39, 45
   - Skills: frontend-ui-architecture, react-testing-library
   - Depends on: contract track · Track: client
10. **K2 MermaidDiagram.** Extend `client/src/components/mermaid-diagram/MermaidDiagram.tsx`. Props become `{ chart: string; onNodeClick?: (label: string) => void; fallback?: ReactNode }`.
    - `initialize({ startOnLoad: false, theme: "dark", securityLevel: "strict", htmlLabels: false, flowchart: { htmlLabels: false } })` (REQ-31).
    - On invalid or failing input, render `fallback` when given, else nothing. Existing behaviour with no fallback stays the same.
    - After the render, one `click` listener on the container: find the closest `g.node`, read its trimmed `textContent`, call `onNodeClick`. Remove the listener on cleanup (REQ-33).
    - Tests: `MermaidDiagram.test.tsx` with `vi.mock("mermaid")`. Cover:
      - the `initialize` args;
      - a parse false → the fallback is shown;
      - a render throw → the fallback is shown;
      - a click on an injected `<g class="node"><text>src/a.ts</text></g>` → `onNodeClick("src/a.ts")`.
    - REQ: 31, 32, 33, 58
    - Skills: react-best-practices, next-best-practices, react-testing-library
    - Depends on: none · Track: client
11. **K3 Tour page shell + header + states.**
    - `client/src/app/repos/[repoId]/tour/page.tsx` renders `<OnboardingTourView />`.
    - `_components/OnboardingTourView/OnboardingTourView.tsx`:
      - `AppShell` crumb `[{ label: activeRepo.full_name }, { label: t("title") }]`;
      - states: no active repo → select-repo prompt; loading skeleton; load error + Retry (`refetch`); `!readiness.cloned` → "repository not cloned yet" with Generate disabled; `tour === null` → empty state with "Generate tour (<provider>/<model>)" from `readiness.model`, no POST on mount.
    - Header:
      - "Onboarding for <repo name>";
      - subtitle via `helpers.subtitleSha(tour)` = `index_sha || commit_sha` (7 chars, REQ-55), N = `files_indexed`, X = `relativeAgo(generated_at)`;
      - Regenerate button (spinner + disabled while pending; the tour stays rendered);
      - Share split button (K5).
    - Inline error from `mutation.error` via `helpers.generateErrorKey(err)`: `ApiError` 409 + code → `inProgress`/`notReady`, 429 → `rateLimited`, other `ApiError` → `server`, else `network`. The tour stays shown.
    - Banners (`_components/TourBanners`), derived in render:
      - skeleton: lists each reason's message; a Resync button only when a reason is in `RESYNC_REASONS = ['index_missing','index_partial','index_failed']` (`constants.ts`, REQ-57);
      - fallback notice when `mutation.data?.attempt.outcome === 'skeleton' && mutation.data.tour.mode === 'full'` (REQ-41);
      - stale: `readiness.stale` → "(<old> → <new>)" from `tour.index_sha` / `readiness.index_sha` + Regenerate.
    - Left `_components/OnThisPage`: five anchors from `SECTION_ORDER` (`constants.ts`), `position: sticky`, active id from one `IntersectionObserver` (REQ-28).
    - Design: `specs/2026-12-03-onboarding-tour.design.md` Screen 1 (layout, header, ON THIS PAGE). The subtitle text follows AC-27, not the design's "last refreshed".
    - Tests: `OnboardingTourView.test.tsx`. Cover:
      - each empty/no-repo/not-cloned/loading/error+retry state;
      - Generate names the model and nothing is POSTed on mount;
      - Regenerate keeps the old tour and shows progress, then the new tour;
      - 409/429/network messages;
      - skeleton banner reasons with Resync posting `/resync` only for index reasons (`flag_off` alone → no button);
      - fallback notice;
      - stale banner shas;
      - subtitle uses `commit_sha` when `index_sha` is `''`;
      - anchor highlight via a stubbed observer callback.
    - REQ: 24–29, 38–42, 45, 55, 57
    - Skills: frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library
    - Depends on: 9 · Track: client
12. **K4 Section cards.** Under `OnboardingTourView/_components/`:
    - `SectionCard`: collapsible, expanded by default, `id` = anchor; renders `note` verbatim in the card when set (REQ-46, REQ-52 exception).
    - `ArchitectureSection`: `Markdown` body (REQ-30) + `MermaidDiagram` with `fallback` = a code block of the source + note (REQ-32). `onNodeClick` opens the blob only when the label is in `helpers.tourPaths(tour)` (REQ-33).
    - `CriticalPathsSection`: rows with path (`shortenPath` + `title`) — reason — "Open" `<a target="_blank" rel="noopener noreferrer">` to `githubBlobUrl(full_name, tour.commit_sha, path)` (REQ-34, REQ-37).
    - `RunStepsSection`: numbered monospace rows + copy button → "Copied" for `COPIED_MS = 2000` (REQ-35).
    - `ReadingPathSection`: numbered path + why.
    - `FirstTasksSection`: title, why, a difficulty tag, files with Open links (REQ-36).
    - Design: `specs/2026-12-03-onboarding-tour.design.md` Screens 1–2 (cards, icons, row layout). First tasks has no design; follow the reading-path row style.
    - Tests: `SectionCards.test.tsx`. Cover:
      - all five cards expanded in order, collapse toggles;
      - markdown with `<script>` and a remote image is not executed or loaded;
      - the diagram fallback code block (mocked mermaid parse false);
      - a node click opens `window.open` for a known path only;
      - Open href encodes segments at `commit_sha`;
      - copy shows "Copied" and clears after 2 s (fake timers);
      - long path tooltip;
      - each section's note shown when empty.
    - REQ: 29–37, 46, 52
    - Skills: frontend-ui-architecture, react-best-practices, react-testing-library
    - Depends on: 10, 11 · Track: client
13. **K5 Share + Markdown export.**
    - `helpers.tourToMarkdown(tour, repoFullName)`: `# Onboarding for …`, commit sha, generated time, five `##` sections in `SECTION_ORDER`, the diagram as a fenced `mermaid` block, notes for empty sections (REQ-44).
    - `_components/ShareButton` split button:
      - "Copy link" → `navigator.clipboard.writeText(location.origin + location.pathname + '#' + activeAnchor)` (REQ-43);
      - "Copy as Markdown" → clipboard;
      - "Download Markdown" → `Blob` + `URL.createObjectURL` + `<a download="onboarding-<repo>.md">`.
    - Tests: `helpers.test.ts` (markdown has 5 sections, a mermaid fence, the sha and time); `ShareButton.test.tsx` (clipboard text includes the active anchor; download creates a blob).
    - REQ: 43, 44
    - Skills: frontend-ui-architecture, react-testing-library
    - Depends on: 11 · Track: client
14. **K6 Messages.** Rewrite `client/messages/en/onboarding.json`. Include:
    - title, subtitle, states, generate/regenerate, errors;
    - banners, with one entry per status reason;
    - section titles, open/copy/copied, difficulty, share menu, diagram fallback note.

    Remove the unused old keys. Each K-step adds its keys; this step checks that no literal user-facing string remains in the new components. The server `note` is the only exception (REQ-52, Q1).
    - REQ: 52
    - Depends on: 11–13 · Track: client

## Parallel tracks
| Track | Steps | Boundaries (globs it may change) | Wave |
|---|---|---|---|
| contract | 1–2 | `server/src/vendor/shared/contracts/knowledge.ts`, `server/src/vendor/shared/index.ts`, `client/src/vendor/shared/contracts/knowledge.ts`, `client/src/vendor/shared/index.ts`, `server/test/onboarding-contracts.test.ts` | 0 |
| server | 3–8 | `server/src/platform/{contained-read,prompt-log}.ts`, `server/src/prompts/onboarding.system.md`, `server/src/modules/onboarding/**`, `server/src/modules/index.ts`, `server/test/{contained-read,onboarding-helpers,onboarding-service,onboarding-routes}.test.ts`, `server/test/onboarding*.it.test.ts` | 1 |
| client | 9–14 | `client/src/lib/hooks/{onboarding,onboarding.test,index}.ts`, `client/src/vendor/ui/nav.ts`, `client/src/components/app-shell/{helpers,helpers.test}.ts`, `client/src/components/mermaid-diagram/**`, `client/src/app/repos/[repoId]/tour/**`, `client/messages/en/onboarding.json` | 1 |

There is no `Track: main` step: mermaid is already installed (R1). Server and client meet only through the contract (HTTP table above). The client also calls the existing `POST /repos/:id/resync`. The `core` and `mcp` tracks are not used.

## Agent handoffs
Run `/sdd-run plan=specs/2026-12-03-onboarding-tour.plan.md` in a new chat.

## Verification
- `sh .claude/scripts/checks.sh --changed` (repo root).
- `cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'`
- `cd server && HOME=<empty dir> OPENAI_API_KEY= OPENROUTER_API_KEY= GITHUB_TOKEN= pnpm exec vitest run .it.test`. This needs Docker; with Rancher Desktop set `DOCKER_HOST`/`TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE` as in server INSIGHTS.
- `cd server && pnpm typecheck`; `cd client && ./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/vitest run` (INSIGHTS pnpm workaround).
- Diff the two `knowledge.ts` copies: the Onboarding block must be byte-identical.
- `git diff --stat` shows no change to `server/src/db/**`, `client/package.json`, `client/pnpm-lock.yaml`, `mcp/`, `reviewer-core/`, or any existing `routes.ts` other than `modules/index.ts`.
- Manual smoke (main session, optional): `next dev`, open `/repos/<id>/tour` for an indexed cloned repo, generate, and check that the diagram renders and that a node click opens GitHub.

## Risks & constraints
- **REQ-52 exception (spec follow-up, Q1).**
  - Section `note` text is server-authored English held in `SECTION_NOTES` (`modules/onboarding/constants.ts`) and rendered verbatim by the client.
  - This deliberately departs from the NFR "All user-facing strings live in `client/messages/en/*.json`". It is accepted because the tour is English-only (AC-21).
  - Follow-up for the user: amend that NFR in `specs/2026-12-03-onboarding-tour.md` to name this exception.
- **Contract drift.** Edit only the Onboarding block of `knowledge.ts`. Do not "fix" the other drift (`AgentVersion*`, comments); it is out of scope.
- **Boundaries.**
  - `service.ts`/`routes.ts`/`helpers.ts` must not import `drizzle-orm` or `db/*`.
  - `helpers.ts` must not import `repository.ts` or `service.ts`.
  - The service imports `resolveFeatureModel` from `modules/settings/feature-models.ts`, as `conventions/service.ts` already does. If `checks.sh` flags it as a cross-module import, raise it rather than copying the resolver.
- **LLM error classification.** "Invalid output" is detected from the provider error message (`/schema validation/i`). A provider that changes its wording will be reported as `llm_failed`. This is guarded by a unit test on both known messages.
- **Index vs clone.** `index_sha` can lag `commit_sha`. Links use `commit_sha` (Q2), and every shown path is re-checked in the clone (R3), so a stale index cannot surface a deleted file.
- **Lock scope.** The in-process lock is per server process. Several server instances could run two generations; this is accepted (single local server).
- **Rate limit.** 429 has code `internal_error`; the client keys on status 429.
- **Security** (`security-reviewer` applies):
  - untrusted repo text → LLM only inside `wrapUntrusted` under `INJECTION_GUARD`, with no keyword scanning;
  - contained reads only;
  - LLM markdown/mermaid rendered with the safe `Markdown` and strict mermaid without HTML labels;
  - the server-side diagram filter (R4);
  - commands are never executed.
- **Files outside the tracks** (main session, at the end): the spec NFR amendment above (user decision); `INSIGHTS.md` entries; a `specs/README.md` index entry if that README lists specs.

## Open questions
None.
