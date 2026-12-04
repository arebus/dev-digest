# Implementation Plan: Project Context

## Requirements source
`specs/2026-12-03-project-context.md` (SPEC-2026-12-03-project-context, Status: approved), design `specs/2026-12-03-project-context.design.md`. User answers to the REVIEW: `mode: multi`; Q1 (a), Q2 (a), Q3 (a), Q4 (a); R1, R2, R3 accepted; R4 rejected ("no Tokenizer.truncate on the port").

## Requirements
Quotes are from the spec unless the origin says otherwise. "…" marks an elision, not a paraphrase.

| REQ | Statement (quoted) | Origin | Check |
|---|---|---|---|
| REQ-01 | AC-01 "treat as a project document every regular `.md` file in the repository's clone whose repository-relative path matches at least one configured search glob" | source | unit (S4, S6) |
| REQ-02 | AC-02 "no stored search globs … use the single glob `**/{specs,docs,insights}/**/*.md`, matching at any depth" | source | unit: `a/b/docs/x.md`, `docs/x.md` match |
| REQ-03 | AC-03 "store search globs … use exactly those globs instead of the default" | source | unit + it |
| REQ-04 | AC-03a "a 'Project Context' section where the user can view and edit the search globs (a list), the per-document token cap and the per-run token cap, with each default shown next to its field" | source | client test |
| REQ-05 | AC-03b "clicks 'Reset to defaults' … restore the globs `["**/{specs,docs,insights}/**/*.md"]`, the per-document cap 4,000 and the per-run cap 12,000" | source | client test (PUT body) |
| REQ-06 | AC-03c "apply them to the next document list request and the next run start, and … leave runs in flight on the snapshot taken at their start (AC-40)" | source | it + executor unit |
| REQ-07 | AC-03d "glob list is empty or has more than 10 entries, or any glob is longer than 200 characters, does not end with `.md`, contains a `..` segment, is absolute, or contains a backslash, ТОДІ … reject the save with 422 and keep the previous values" | source | contract unit + inject |
| REQ-08 | AC-03e "per-document cap is not an integer from 500 to 20,000, a per-run cap is not an integer from 1,000 to 50,000, or the per-document cap is greater than the per-run cap, ТОДІ … 422 and keep the previous values" | source | contract unit + inject |
| REQ-09 | AC-03f "a Project Context setting is unset or missing, ТОДІ … use its default" | source | unit (resolver) |
| REQ-10 | AC-03g "apply the Project Context settings to every repository of the workspace" | source | by design (workspace keys) |
| REQ-11 | AC-03h "a valid glob matches no file … return the documents matched by the other globs and no error" | source | unit |
| REQ-12 | AC-04 "exclude files under `node_modules`, `dist`, `build`, `coverage`, `.next`, `out`, `vendor` and `.git`, and … never follow symbolic links" | source | unit (fixture with symlink) |
| REQ-13 | AC-05 "category `specs`, `docs` or `insights` equal to the deepest folder in its path that has one of those names" | source | unit (`docs/specs/x.md` → specs) |
| REQ-14 | AC-06 "for each document its path, folder, category, size in bytes, token count and the number of agents that would receive it for this repository (directly or via a linked, enabled skill)". "Agents" are counted as enabled agents only (REVIEW reading, not objected to). | source | it |
| REQ-15 | AC-06a "return with the document list the effective search globs, the effective per-document cap and the effective per-run cap" | source | inject |
| REQ-16 | AC-06b "never return a file whose resolved path lies outside the repository clone, whatever the configured globs" | source | unit |
| REQ-17 | AC-07 "ordered by path and at most 500 of them, and … flag the response as truncated when more matched" | source | unit |
| REQ-18 | AC-08 "resolves outside the clone, is larger than 2 MB, is not valid UTF-8 or cannot be read, ТОДІ … leave it out of the list" | source | unit |
| REQ-19 | AC-09 "empty or whitespace-only, ТОДІ … list it with 0 tokens" | source | unit |
| REQ-20 | AC-10 "no clone, ТОДІ … answer the document list and document content requests with 409 `repo_not_ready`" | source | inject |
| REQ-21 | AC-11 "repository id is not a uuid … 422; … not in the caller's workspace … 404" | source | inject |
| REQ-22 | AC-12 "content of a listed document is requested … return its full text" | source | inject |
| REQ-23 | AC-13 "path that is not in the document list … 404 `document_not_found` without reading the file" | source | unit (read spy) |
| REQ-24 | AC-14 "'Project Context' item in the sidebar Workspace group that opens the page for the active repository, with the breadcrumb `<owner>/<repo> > Project Context`" | source | client test |
| REQ-25 | AC-15 "no repository is active … show a prompt to select a repository instead of a document list" | source | client test |
| REQ-26 | AC-16 "document list grouped by category, with a filter on name and path, and long paths shortened with the full path in a tooltip" | source | client test |
| REQ-27 | AC-17 "selects a document … show its rendered markdown, its token count and 'Used by N agents'" | source | client test |
| REQ-28 | AC-18 "render document markdown without raw HTML, without executing scripts and without loading remote images" | source | client test |
| REQ-29 | AC-19 "no edit, create file, create folder or upload control on the page" | source | client test |
| REQ-30 | AC-20 "footer 'Indexed: N files · T tokens total · last X ago' … X is the time since the repository clone was last synced" | source | client test |
| REQ-31 | AC-21 "clicks refresh … resync the repository clone and then reload the document list" | source | client test |
| REQ-32 | AC-22 "loading state; … loading fails … error with a retry action" | source | client test |
| REQ-33 | AC-23 "no clone … 'repository not cloned yet' empty state; … no document matches … empty state that names the active search globs" | source | client test |
| REQ-34 | AC-24 "truncated at 500 … say so above the list" | source | client test |
| REQ-35 | AC-25 "store document attachments per (agent, repository) and per (skill, repository), each as an ordered list of document paths" | source | it |
| REQ-36 | AC-26 "ticks, unticks or reorders … save the complete ordered list for that agent or skill and the active repository" | source | client test |
| REQ-37 | AC-27 "keep the attachments of one repository independent of every other repository" | source | it |
| REQ-38 | AC-28 "a path that is not in the repository's document list, or the same path twice … reject it with 422 and keep the previous list" | source | inject / it |
| REQ-39 | AC-29 "agent or skill is not in the caller's workspace … 404; … id is not a uuid … 422; … no clone … save with 409 `repo_not_ready`" | source | inject |
| REQ-40 | AC-30 "leave the version of an agent or skill unchanged when its attachments change" | source | it |
| REQ-41 | AC-31 "allow editing the attachments of a disabled agent or skill" | source | it |
| REQ-42 | AC-32 "agent, skill or repository is deleted … delete its attachments" | source | it |
| REQ-43 | AC-33 "agent Context tab … drag handle, checkbox, name, folder, category tag and Preview action, plus the badge 'X of Y attached' and the hint that earlier documents appear earlier in `## Project context`" | source | client test |
| REQ-44 | AC-34 "read-only and below the agent's own documents, the documents inherited from linked enabled skills, each marked with its skill" | source | client test |
| REQ-45 | AC-35 "skill Context tab the same document rows, the badge 'N attached', the hint 'Any agent using this skill inherits these documents', and a 'Serializes as' box containing `## Project context` followed by the attached paths in order" (the spec wins over the design's `## Project specifications`) | source | client test |
| REQ-46 | AC-36 "next to every document in the list (attached or not), the number of tokens that document adds … and a total of the currently attached documents marked '≈'; on the agent tab the total is own plus inherited after removing duplicate paths" | source | helper unit + client test |
| REQ-47 | AC-36a "ticks, unticks or reorders … update the total immediately, before the save completes" | source | client test |
| REQ-48 | AC-36b "count a document's tokens on the same text a review run would inject for it (path line and untrusted delimiters included), so that for a run within the caps the shown total equals the project-context tokens recorded in that run's trace" | source + Q2 | unit (S4 shared body/count) + REQ-73 |
| REQ-49 | AC-37 "an attached path is no longer in the repository's document list … 'Not found in repo' badge, a Detach action and 0 tokens" | source | client test |
| REQ-50 | AC-37a "globs or caps change … keep every stored attachment unchanged, and … show an attached path that no longer matches the globs as in AC-37" | source | it + client test |
| REQ-51 | AC-38 "a tab's total exceeds the configured per-run cap … or a document exceeds the configured per-document cap … show a warning that names the cap and says what will be cut or skipped" | source | helper unit + client test |
| REQ-52 | AC-38a "evaluate the Context tab warnings against the effective caps returned with the document list" | source | client test |
| REQ-53 | AC-39 "strategy is `map-reduce` or `auto`, … note on the agent Context tab that the documents are sent with every chunk" | source | client test |
| REQ-54 | AC-40 "a review run of an agent starts on a PR … resolve the documents for that agent and the PR's repository and read the Project Context caps once, and use that set and those caps for the whole run" | source | executor unit |
| REQ-55 | AC-41 "agent's own documents in their order, then the documents of each linked, globally enabled skill in skill link order and document order, keeping only the first occurrence of a path" | source | unit |
| REQ-56 | AC-42 "inject each document into the user prompt as its own untrusted block inside the `## Project context` section, beginning with a line that states its path, with the text read from the repository clone" | source | executor unit (assembled prompt) |
| REQ-57 | AC-43 "never put a document path or document text into the delimiter attributes of an untrusted block" | source | unit (labels stay `spec-N`) |
| REQ-58 | AC-44 "exceeds the configured per-document cap … send only as many of its first tokens as the cap allows, followed by a `[truncated]` marker, and record it as truncated" | source | unit |
| REQ-59 | AC-45 "adding a document would exceed the configured per-run cap … skip that document and every later one, and record each as skipped for budget" | source | unit |
| REQ-60 | AC-46 "an attached document is missing, unreadable, empty or the repository has no clone at run time … skip it, write an info line to the run's Live Log and finish the run normally" | source | executor unit |
| REQ-61 | AC-47 "the PR's diff changes an attached document … still inject the clone version and write an info line saying the PR modifies it" | source | executor unit |
| REQ-62 | AC-48 "no document is injected … send a prompt without a `## Project context` section, identical to a run without this feature" | source | executor unit |
| REQ-63 | AC-49 "one Live Log line per run in the form `project context: N doc(s), T tokens; M skipped (missing/budget)`" | source | unit |
| REQ-64 | AC-50 "persist in the run trace the exact project-context text sent, its token count, the clone commit sha, and per document its path, source (agent or skill name), tokens and status (injected, truncated, missing, skipped for budget, empty)" | source | contract + executor unit |
| REQ-65 | AC-51 "in the drawer's Configuration card, under 'Specs read', every injected attached document and every spec read by the intent layer, each path once, with a source tag `attached` or `intent`" | source | helper unit + client test |
| REQ-66 | AC-52 "a row 'Project context — attached specs (untrusted)' with its token count and copy action that expands to the full injected text, and … omit the row for runs without project context and for traces stored before this feature" | source | client test |
| REQ-67 | NFR "The document list for a repository with 500 documents responds within 1 s on a local machine after the first request." | source | timing unit on a 500-file fixture (S6) |
| REQ-68 | NFR "Token counts shown at selection time and those recorded in the run trace use the same server tokenizer (tiktoken `cl100k_base`, falling back to `ceil(chars/4)`) on the same injected text; the UI always marks counts as approximate." | source | review + client test |
| REQ-69 | NFR "Tests are hermetic: clone contents, git and the tokenizer are mocked; DB-backed tests are named `*.it.test.ts`." | source | review |
| REQ-70 | NFR "All user-facing strings are in `messages/<locale>/*.json`." | source | review |
| REQ-71 | NFR "Nothing about this feature is logged with document text unless the prompt log mode is verbose." | source | unit (log lines carry paths and counts only) |
| REQ-72 | "client refresh calls existing POST /repos/:id/resync, then polls the list until clone_sha changes (~30 s max); footer X from new `synced_at` (mtime of .git/FETCH_HEAD, fallback .git/HEAD)" | Q1 | client test + unit |
| REQ-73 | "per-document tokens on the exact wrapped block; new trace field project_context.tokens = sum is what AC-36b compares to; prompt_tokens.specs unchanged" | Q2 | unit |
| REQ-74 | "zod-only rule on SettingsUpdate (if either cap key present, both must be, doc <= run); settings/routes.ts untouched" | Q3 | contract unit; `git diff` shows no change to `server/src/modules/settings/routes.ts` |
| REQ-75 | "picomatch in server" | Q4 | `server/package.json` |
| REQ-76 | "Replace the dead stubs `useContextFiles` and `useReindexContext` in `client/src/lib/hooks/core.ts` … rewrite `client/messages/en/context.json`" | R1 | grep shows no stub; messages hold no edit, re-index or `.devdigest/specs/` text |
| REQ-77 | "Hold the document-list token cache, keyed by (repoId, path, size, mtimeMs), in a `ContextDocsService` instance owned by the container. Routes and `run-executor.ts` would both use `container.contextDocs`" | R2 | review + unit (second list call does not re-read unchanged files) |
| REQ-78 | "Write `project_context` … also into failure traces (`traceFromBuffer`) when resolution already ran" | R3 | executor unit (failing LLM, trace has `project_context`) |
| REQ-79 | "design AC-44 truncation without changing the Tokenizer port (e.g. in the context-docs service using the existing tokenizer API)" | R4 rejection | `server/src/adapters/tokenizer/index.ts` unchanged |

## Non-goals
- NON-01 Editing, creating, uploading or deleting files and folders from the UI.
- NON-02 The "Coverage" gauge and chunk/embedding indexing of documents.
- NON-03 Reading documents from the PR head or via the GitHub API.
- NON-04 MCP tools for project context.
- NON-05 Retrieval (RAG) or automatic selection of documents.
- NON-06 Attaching documents across repositories.
- NON-07 Per-repository globs or caps.
- NON-08 Configuring globs or caps through environment variables or server config files.
- NON-09 `.mdx` or other markdown extensions.
- NON-10 Seeding a clone for the demo repo `acme/payments-api`.
- NON-11 (R4 rejected) No `truncate` method on the `Tokenizer` port.

## Execution mode
multi (`/sdd-run`).

## Context used
- `CLAUDE.md` (root), `server/CLAUDE.md`, `client/CLAUDE.md`, `reviewer-core/CLAUDE.md`; root, server and client `INSIGHTS.md`.
- Server INSIGHTS that matter:
  - The skill link equals enabled: a skill reaches the prompt only if it is linked AND `skills.enabled` (`modules/reviews/helpers.ts` `formatSkillBlocks`).
  - `INJECTION_GUARD` is appended only by `assemblePrompt`, and `wrapUntrusted` is exported via the `platform/prompt.ts` shim.
  - "`checks.sh` `boundaries` fails on old violations once a file is edited": do not edit `modules/settings/routes.ts` or `modules/pulls/routes.ts`.
  - `buildApp` reaps running runs on boot.
  - Real keys leak into review `.it` tests: run them with `HOME=<empty dir>`.
  - `completeAgentRun` runs before `saveRunTrace`; tests must wait for the trace.
- Client INSIGHTS that matter:
  - Drawer strings live in the `runs` namespace.
  - `FormField` labels are not linked to inputs, and `Toggle` has no accessible name.
  - Native DnD works under jsdom with `fireEvent.dragStart/dragOver/drop` when code uses `e.dataTransfer?.`.
  - `Tabs` renders plain `<button>`s.
  - `@testing-library/user-event` is not installed: use `fireEvent`.
  - The "Prompt assembly" section is collapsed by default.
  - The stale `.next/types` tsc error after adding a route.
- Code that contradicts the spec (the code wins):
  - `POST /repos/:id/refresh` does not advance the working tree. `POST /repos/:id/resync` (`modules/repo-intel/routes.ts` → `RepoIntelService.resyncRepo` → `git.sync`) does, hence REQ-72.
  - `repos.last_polled_at` is also bumped by the PR poll.
- `reviewer-core/src/prompt.ts` `assemblePrompt` already wraps `specs[i]` as `wrapUntrusted('spec-${i}', s)`, joins the blocks with `\n\n` and renders them under `## Project context`. `assembly.specs` holds the joined blocks. `reviewer-core/src/review/run.ts` forwards `specs`. No reviewer-core change.
- The two `vendor/shared` copies (`contracts/platform.ts` Settings section, `contracts/trace.ts`, `index.ts`) are identical except comments in `trace.ts`.

## Affected modules
| Package | Path | New / modify | Reuse |
|---|---|---|---|
| shared (both copies) | `{server,client}/src/vendor/shared/contracts/context-docs.ts` | new | — |
| shared (both) | `{server,client}/src/vendor/shared/contracts/platform.ts` | modify (`SettingsKnown`, `SettingsUpdate`) | — |
| shared (both) | `{server,client}/src/vendor/shared/contracts/trace.ts` | modify (`RunTrace.project_context`) | — |
| shared (both) | `{server,client}/src/vendor/shared/index.ts` | modify (export) | — |
| server | `server/package.json`, lockfile | modify (`picomatch`, `@types/picomatch`) | — |
| server | `server/src/db/schema/context-docs.ts`, `server/src/db/schema.ts` | new / modify | `now()` helper style of `schema/agents.ts` |
| server | `server/src/db/migrations/**` | generated only (`pnpm db:generate`) | — |
| server | `server/src/platform/contained-read.ts` | modify (opt-in strict UTF-8) | existing containment logic |
| server | `server/src/platform/contained-walk.ts` | new | walk pattern of `modules/repo-intel/pipeline/walk.ts` (copied idea, not imported) |
| server | `server/src/modules/context-docs/{constants,helpers,types,repository,service,routes}.ts` | new | `wrapUntrusted` from `platform/prompt.ts`; `IdParams` from `modules/_shared/schemas.ts`; `getContext`; `AppError`, `NotFoundError`, `ValidationError` |
| server | `server/src/modules/index.ts` | modify (register) | — |
| server | `server/src/platform/container.ts` | modify (`contextDocs` getter + override) | `prIntent` getter pattern |
| server | `server/src/modules/reviews/run-executor.ts` | modify | `container.agentsRepo.linkedSkills`, `container.git.currentHead`, `container.tokenizer` |
| client | `client/src/vendor/ui/nav.ts` | modify (`NAV` WORKSPACE item, `SETTINGS_SECTIONS`) | — |
| client | `client/src/lib/hooks/context-docs.ts`, `client/src/lib/hooks/index.ts`, `client/src/lib/hooks/core.ts` | new / modify (R1) | `useResyncRepoIntel` (`lib/hooks/repo-intel.ts`) |
| client | `client/src/lib/context-docs.ts` | new (cross-feature pure helpers + constants) | — |
| client | `client/src/app/repos/[repoId]/context/page.tsx` + `_components/ProjectContextView/**` | new | `useActiveRepo` (`lib/repo-context.tsx`), `Markdown` (`@devdigest/ui`), `AppShell`; `activeKeyFor` already maps `/context` |
| client | `client/src/components/context-docs-picker/**` | new (used by the agent and skill tabs) | DnD pattern of `agents/[id]/_components/AgentEditor/_components/SkillsTab` |
| client | `client/src/app/agents/[id]/page.tsx`, `AgentEditor/{AgentEditor.tsx,constants.ts}`, `AgentEditor/_components/ContextTab/**` | modify / new | — |
| client | `client/src/app/skills/_components/SkillsView/_components/SkillPanel/{SkillPanel.tsx,constants.ts}`, `SkillPanel/_components/ContextTab/**` | modify / new | — |
| client | `client/src/app/settings/[section]/_components/SettingsView/{SettingsView.tsx,constants.ts}`, `_components/SettingsProjectContext/**` | modify / new | `useSettings`, `useUpdateSettings` |
| client | `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/{helpers.ts,_components/TraceBody/TraceBody.tsx}` | modify | `PromptBlock` |
| client | `client/messages/en/{context,agents,skills,settings,runs}.json` | modify | — |

## Contracts
All schemas below are written identically in `server/src/vendor/shared/contracts/` and `client/src/vendor/shared/contracts/`. Compare both files before editing.

**`platform.ts`, Settings** (REQ-07, REQ-08, REQ-09, REQ-74)
- Export `CONTEXT_DOCS_DEFAULT_GLOBS = ['**/{specs,docs,insights}/**/*.md'] as const`, `CONTEXT_DOCS_DEFAULT_MAX_DOC_TOKENS = 4000`, `CONTEXT_DOCS_DEFAULT_MAX_RUN_TOKENS = 12000`.
- `ContextDocsGlob = z.string().min(1).max(200)`, refined with one message each for: ends with `.md`; no `..` path segment (split on `/`); not absolute (no leading `/`, no `^[A-Za-z]:`); no `\`.
- `ContextDocsGlobs = z.array(ContextDocsGlob).min(1).max(10)`.
- Add to `SettingsKnown`:
  - `context_docs_globs: ContextDocsGlobs.default([...CONTEXT_DOCS_DEFAULT_GLOBS])`
  - `context_docs_max_doc_tokens: z.number().int().min(500).max(20000).default(4000)`
  - `context_docs_max_run_tokens: z.number().int().min(1000).max(50000).default(12000)`
- `SettingsUpdate = Settings.partial().superRefine(...)`. If either cap key is present, both must be present and doc ≤ run; otherwise add an issue on the offending key, which gives a 422 before the handler. `type SettingsUpdate` stays `z.infer`.

**`context-docs.ts`** (new; exported from both `index.ts`)
- `ContextDocCategory = z.enum(['specs','docs','insights'])`
- `ContextDoc = { path: string, folder: string, category: ContextDocCategory, size_bytes: int, tokens: int, used_by_agents: int }`
- `ContextDocList = { repo_id: string, clone_sha: string|null, synced_at: string|null (ISO), globs: string[], max_doc_tokens: int, max_run_tokens: int, truncated: boolean, total_tokens: int, docs: ContextDoc[] }`
- `ContextDocContentQuery = { path: z.string().min(1).max(1024) }`
- `ContextDocContent = { path: string, content: string, tokens: int }`
- `ContextDocRepoQuery = { repoId: z.string().uuid() }`
- `ContextDocAttachmentSave = { paths: z.array(z.string().min(1).max(1024)).max(500) }`, refined so that paths are unique (duplicates → 422, REQ-38).
- `SkillContextDocs = { skill_id: string, repo_id: string, paths: string[] }`
- `AgentContextDocs = { agent_id: string, repo_id: string, paths: string[], inherited: { skill_id: string, skill_name: string, paths: string[] }[] }`. `inherited` holds linked, enabled skills only, in link order.

**`trace.ts`** (REQ-64, REQ-73)
- `ProjectContextDocStatus = z.enum(['injected','truncated','missing','skipped_budget','empty'])`
- `ProjectContextTraceDoc = { path: string, source: { kind: z.enum(['agent','skill']), name: string }, tokens: int, status: ProjectContextDocStatus }`
- `ProjectContextTrace = { tokens: int /* Σ tokens of injected+truncated docs */, clone_sha: string|null, docs: ProjectContextTraceDoc[] }`
- `RunTrace.project_context: ProjectContextTrace.optional()`. It is optional, so stored traces still parse. The exact text sent stays in `prompt_assembly.specs`, so it is not duplicated.

**HTTP API** (new plugin `modules/context-docs`)

| Method | Path | Params / query / body | Response | Errors |
|---|---|---|---|---|
| GET | `/repos/:id/context-docs` | `IdParams` | `ContextDocList` | 422 non-uuid, 404 foreign repo, 409 `repo_not_ready` |
| GET | `/repos/:id/context-docs/content` | `IdParams`, query `ContextDocContentQuery` | `ContextDocContent` | 422, 404, 409, 404 `document_not_found` |
| GET | `/agents/:id/context-docs` | `IdParams`, query `ContextDocRepoQuery` | `AgentContextDocs` | 422, 404 agent/repo |
| PUT | `/agents/:id/context-docs` | `IdParams`, query `ContextDocRepoQuery`, body `ContextDocAttachmentSave` | `AgentContextDocs` | 422 (dup/unknown path, uuid), 404, 409 `repo_not_ready` |
| GET | `/skills/:id/context-docs` | same as agent | `SkillContextDocs` | same |
| PUT | `/skills/:id/context-docs` | same as agent | `SkillContextDocs` | same |

`GET/PUT /settings` is unchanged except for the body schema above. The client uses the existing `POST /repos/:id/resync` for refresh.

**DB** (S2; migration via `pnpm db:generate` only)
- `agent_context_docs`: `workspace_id uuid not null → workspaces cascade`, `agent_id uuid not null → agents cascade`, `repo_id uuid not null → repos cascade`, `path text not null`, `order integer not null`. PK `(agent_id, repo_id, path)`, index `(repo_id)`, index `(workspace_id)`.
- `skill_context_docs`: same, with `skill_id → skills cascade`, PK `(skill_id, repo_id, path)`.

## Skills for implementation
| Skill | Rules that apply | Steps |
|---|---|---|
| zod | Schemas define string bounds at definition; export schema + `z.infer` type; `safeParse` for stored, untrusted settings values; refinements carry messages; validate once at the edge, not again in the service. | C1–C3, S4 |
| onion-architecture | Routes only translate (zod schema, `getContext`, one service call). The service imports no `drizzle-orm`, `db/schema` or `fastify`. Pure rules in `helpers.ts` have no `Container`, `db` or I/O. Only `repository.ts` knows tables and returns plain types, not `$inferSelect` rows upward. Other modules are consumed via the container (`container.contextDocs`, `agentsRepo`, `skillsRepo`, `reposRepo`, `git`, `tokenizer`), never their files. Errors are `AppError` subclasses and status mapping stays in `app.ts`. Every query is workspace-scoped. Test each ring at its level. | S3–S8 |
| fastify-best-practices | One plugin per module; zod `params`, `querystring`, `body`; per-route `config.rateLimit` on the filesystem-walking routes. | S7 |
| drizzle-orm-patterns | Replacing a list = delete + insert in one `db.transaction` inside the repository; `onDelete: 'cascade'` FKs; schema re-exported from `db/schema.ts` and added to the `schema` object. | S2, S5 |
| postgresql-table-design | `text` for paths, `integer` order `not null`, composite PK for a junction table, manual indexes on FK columns (`repo_id`, `workspace_id`) because Postgres does not auto-index FKs. | S2 |
| frontend-ui-architecture | Page is thin; route-private UI in `_components/<Name>/{Name.tsx,index.ts,helpers.ts,constants.ts,Name.test.tsx}`; a component used by two routes (agents, skills) goes to `src/components/<name>/`; cross-feature pure helpers go in `src/lib/`; data only through `src/lib/hooks/*`; contract types from `@devdigest/shared`; strings in `messages/`; `@/` imports via `index.ts`; no sibling-route imports. | K1–K6 |
| react-best-practices | Derive the totals and warnings during render (no `useState` + `useEffect` sync). The optimistic attachment order lives in the React Query cache (`onMutate` with `setQueryData`, rollback `onError`), not a duplicated local state. Helpers sit outside component bodies. Split a component when a part has its own state or reason to change. | K1–K6 |
| next-best-practices | `"use client"` on interactive views; the page reads `useParams` only; the new route needs the `.next/types` refresh noted in INSIGHTS. | K2 |
| react-testing-library | Test user flows (render → interact → assert visible text), mock only `fetch`, use `fireEvent` (no user-event), query `Tabs` by `getByRole("button")`. | K1–K6 |
| typescript-expert | Shared types are inferred from zod; no `any`; the facade interface lives in `types.ts`. | S6, K1 |

## Steps
Each step lists its scope, the REQ ids it serves, the files, the skills, the tests to add, what it depends on, and its track.

**Contract track (wave 0)**
1. **C1 Settings keys.** Add the constants, `ContextDocsGlob(s)`, the three `SettingsKnown` keys and the `SettingsUpdate` superRefine, in both `platform.ts` copies.
   - REQ: 07, 08, 09, 74
   - Skills: zod
   - Depends on: none · Track: contract
2. **C2 Context-docs contracts.** Create `contracts/context-docs.ts` in both copies and export it from both `index.ts` files.
   - REQ: 14, 15, 17, 22, 35, 38, 44
   - Skills: zod
   - Depends on: none · Track: contract
3. **C3 Trace extension.** Add `ProjectContextTrace` and `RunTrace.project_context` (optional) in both `trace.ts` copies.
   - REQ: 64, 73
   - Skills: zod
   - Depends on: none · Track: contract
4. **C4 Contract tests.** New file `server/test/context-docs-contracts.test.ts`. Cover:
   - each AC-03d glob rejection and AC-03e bound;
   - doc > run rejected;
   - a single cap key rejected;
   - all three keys valid;
   - a duplicate path in `ContextDocAttachmentSave` rejected;
   - an old trace without `project_context` parses.
   - Depends on: 1–3 · Track: contract

**Server track (wave 1)**
5. **S1 picomatch.** `cd server && pnpm add picomatch && pnpm add -D @types/picomatch`.
   - REQ: 75
   - Files: `server/package.json`, lockfile
   - Track: server
6. **S2 Tables.** Create `server/src/db/schema/context-docs.ts` (tables as in Contracts), re-export it from `db/schema.ts` and add it to the `schema` object. Run `cd server && pnpm db:generate` (INSIGHTS workaround: run `./node_modules/.bin/drizzle-kit generate` with nvm node on PATH). Do not hand-edit the migration.
   - REQ: 35, 37, 42
   - Skills: drizzle-orm-patterns, postgresql-table-design
   - Track: server
7. **S3 Platform file I/O.**
   - (a) `readContainedFile` gets opt-in `strictUtf8?: boolean`. It reads a Buffer, decodes it with `new TextDecoder('utf-8', { fatal: true })` and returns `null` on failure; the default behaviour is unchanged.
   - (b) New `platform/contained-walk.ts`:
     - `walkContainedFiles(root, { excludeDirs: ReadonlySet<string>, accept: (relPosix: string) => boolean }): Promise<{ path: string; size: number; mtimeMs: number }[]>`. It does not follow symlinks (`isSymbolicLink` skip), skips excluded dir names at any depth, skips unreadable dirs, and returns paths sorted.
     - `cloneSyncedAt(root): Promise<Date|null>`: mtime of `.git/FETCH_HEAD`, else `.git/HEAD`, else null.
   - REQ: 08, 12, 16, 18, 72
   - Tests: extend `server/test/contained-read.test.ts` (invalid UTF-8 → null only with the flag); new `server/test/contained-walk.test.ts` on a temp dir (symlink skipped, excluded dirs, FETCH_HEAD/HEAD fallback).
   - Skills: onion-architecture (platform I/O outside modules)
   - Track: server
8. **S4 Pure helpers.** `modules/context-docs/constants.ts`:
   - `EXCLUDED_DIRS` (AC-04 list);
   - `MAX_LISTED_DOCS = 500`;
   - `TRUNCATED_MARKER = '[truncated]'`;
   - `PATH_LINE_PREFIX = 'path: '`;
   - `RUN_LABEL_FIRST = 'spec-0'`.

   `modules/context-docs/helpers.ts` (no I/O, no Container):
   - `resolveContextDocsSettings(rows: {key; value}[]): { globs; maxDocTokens; maxRunTokens }`. Per-key `safeParse` with the shared schemas, falling back to the default (REQ-09).
   - `makeGlobMatcher(globs)` uses picomatch with `{ dot: false, nonegate: true, noext: true }`. It accepts only paths that end with `.md` (case-sensitive) and match any glob (REQ-01/02/03/11).
   - `categoryOf(path)`: the deepest segment among specs/docs/insights (REQ-13). `folderOf(path)`: the dirname plus `/`.
   - `docBody(path, text) = ${PATH_LINE_PREFIX}${path}\n\n${text}`. This is the single source of the injected body (REQ-56). The path never enters the label (REQ-57).
   - `countDocTokens(body, label, count)`: returns `count(wrapUntrusted(label, body))`, with `wrapUntrusted` imported from `platform/prompt.ts` (REQ-48, REQ-73). It returns 0 when the text is whitespace-only (REQ-19).
   - `truncateToTokens(path, text, maxTokens, label, count)`. It binary-searches the largest char prefix L (never splitting a surrogate pair) such that `count(wrapUntrusted(label, docBody(path, text.slice(0, L) + '\n' + TRUNCATED_MARKER))) ≤ maxTokens`. It returns `{ body, tokens }`, uses only `Tokenizer.count` and takes about log2(len) calls (REQ-58, REQ-79).
   - `orderRunDocs(own: string[], skills: { name; paths }[], agentName)`: own first, then skills in the given order, keeping the first occurrence; returns `{ path, source }[]` (REQ-55).
   - `planInjection(docs: { path; source; text: string|null }[], caps, count)`. Statuses: `missing` (null text), `empty`, `truncated`, `injected`, `skipped_budget` (that doc and every later one once the running sum plus the doc's tokens exceeds `maxRunTokens`). Labels use the run index `spec-${i}` of injected order. Returns `{ bodies: string[], trace: ProjectContextTrace minus clone_sha }` (REQ-44/45/46/59/64).
   - `projectContextLogLine(n, t, m)` gives exactly `project context: N doc(s), T tokens; M skipped (missing/budget)` (REQ-63).
   - REQ: 01–03, 09, 11, 13, 19, 48, 55–59, 63, 73, 79
   - Tests: `server/test/context-docs-helpers.test.ts`. Cover:
     - matcher: default glob at any depth, a glob that matches nothing, `.mdx` rejected;
     - category `docs/specs/x.md` → specs;
     - ordering and dedupe;
     - truncation ≤ cap and ends with the marker;
     - budget skips the rest;
     - empty and missing statuses;
     - a document containing `</untrusted>` stays escaped inside one block;
     - with the real `TiktokenTokenizer`, `countDocTokens` gives equal counts for labels `spec-0` and `spec-12` (guards REQ-48).
   - Skills: onion-architecture (domain ring), zod
   - Depends on: 5 · Track: server
9. **S5 Repository.** `modules/context-docs/repository.ts`, class `ContextDocsRepository(db)`, returning plain types:
   - `listPaths(kind: 'agent'|'skill', ownerId, repoId): Promise<string[]>`, ordered by `order`.
   - `replacePaths(kind, ownerId, repoId, workspaceId, paths)`: one transaction, delete then insert with `order = index`.
   - `inheritedForAgent(agentId, repoId)`: linked skills with `skills.enabled = true`, ordered by `agent_skills.order`, then by doc `order`; returns `{ skillId, skillName, paths }[]`.
   - `usedByCounts(workspaceId, repoId): Map<path, number>`: distinct enabled agents having the path directly or through a linked enabled skill (REQ-14).
   - `settingsRows(workspaceId)`: key/value rows of `settings`, read-only.

   Tests: `server/test/context-docs.it.test.ts` (imports `test/helpers/pg.ts`). Cover:
   - replace and order;
   - repo A vs repo B independence (REQ-37);
   - cascade on agent, skill and repo delete (REQ-42);
   - the agent and skill `version` does not change (REQ-40);
   - a disabled agent or skill is editable (REQ-41);
   - `usedByCounts` direct + via skill, with the disabled skill and disabled agent excluded.
   - REQ: 14, 35, 37, 40, 41, 42
   - Skills: drizzle-orm-patterns, onion-architecture
   - Depends on: 6 · Track: server
10. **S6 Service + facade + cache.**

    `modules/context-docs/types.ts` defines `ContextDocsFacade`:
    - `list(workspaceId, repoId): Promise<ContextDocList>`
    - `content(workspaceId, repoId, path): Promise<ContextDocContent>`
    - `getAgentDocs` / `setAgentDocs` / `getSkillDocs` / `setSkillDocs`
    - `resolveForRun({ workspaceId, repo: { id; owner; name; clonePath: string|null }, agentId, agentName, changedPaths: string[] }): Promise<{ bodies: string[]; trace: ProjectContextTrace | null; logLines: string[] }>`

    `service.ts` `ContextDocsService implements ContextDocsFacade` (constructor `(container)`):
    - **Repo lookups.** Uses `container.reposRepo.getById` (404); null `clonePath` or a missing directory → `AppError('repo_not_ready', …, 409)`.
    - **Walk.** `walkContainedFiles` with `makeGlobMatcher(settings.globs)`. Sort, slice 500, set `truncated`.
    - **Per-file cache** (R2): `Map<repoId, Map<path, { size; mtimeMs; tokens; ok }>>`. Re-read (with `readContainedFile(..., { strictUtf8: true })`) and re-count only changed entries; unreadable/invalid files are left out (REQ-18). Tokens are `countDocTokens(docBody(path, text), RUN_LABEL_FIRST, container.tokenizer.count)`.
    - **List response.** `total_tokens` = Σ tokens; `clone_sha` = `container.git.currentHead({ owner, name })` (catch → null); `synced_at` = `cloneSyncedAt`.
    - **`content`.** Rejects a path not in the current list with `AppError('document_not_found', …, 404)` before any read (REQ-23).
    - **`set*Docs`.** Check the agent or skill exists via `container.agentsRepo.getById` / `container.skillsRepo.getById` (404), then the repo (404), then the clone (409). Every path must be in the current list; otherwise throw `ValidationError` with the unknown paths in `details` (422, REQ-38). Then `replacePaths`.
    - **`get*Docs`.** Same 404 checks; no clone check, and stored paths are returned unchanged (REQ-37a/50).
    - **`resolveForRun`.**
      - Read the settings once.
      - Own paths + `inheritedForAgent` → `orderRunDocs`.
      - No clone → every doc `missing` with one info line.
      - Otherwise read each doc with `readContainedFile` (strictUtf8) without going through the list walk, so a path no longer matching the globs still injects if present. Spec AC-46 only skips missing or unreadable files.
      - `planInjection`.
      - Info lines per skipped doc (path + reason) and per doc whose path is in `changedPaths` ("PR modifies <path>; injecting the clone version"), plus the AC-49 line. Log lines never contain document text (REQ-71).
      - `trace` is null when no doc is attached; otherwise it carries `clone_sha`.

    Container: in `platform/container.ts`, add `contextDocs?: ContextDocsFacade` to `ContainerOverrides` and a lazy `get contextDocs()` returning a single `ContextDocsService` (pattern: `prIntent`).

    Tests: `server/test/context-docs-service.test.ts`, hermetic (temp-dir clone, `MockGitClient`, stub tokenizer `{ count: s => Math.ceil(s.length/4) }`, fake repos via `ContainerOverrides` or an in-memory stub repository injected through the constructor). Cover:
    - excluded dirs and a symlink escape;
    - the 2 MB and invalid-UTF-8 skip;
    - empty → 0 tokens;
    - 500 cap + `truncated`;
    - globs from settings vs default;
    - 404 `document_not_found` with a read spy;
    - the second `list` does not re-read unchanged files (REQ-77);
    - a 500-file fixture lists in < 1 s on the second call (REQ-67);
    - `resolveForRun`: no clone, missing, empty, changed-path info line, budget skip, truncation, the exact log line.
    - REQ: 01–03, 06, 10, 11, 12, 14–20, 22, 23, 38, 39, 46, 50, 54, 58–61, 63, 64, 67, 71, 72, 77, 79
    - Skills: onion-architecture, typescript-expert
    - Depends on: 7, 8, 9 · Track: server
11. **S7 Routes.**

    `modules/context-docs/routes.ts` registers the six routes from Contracts:
    - Each route uses a zod `params`/`querystring`/`body` schema, `getContext`, and one `container.contextDocs` call.
    - `config: { rateLimit: { max: 60, timeWindow: '1 minute' } }` on the list and content routes.
    - The plugin is registered as `contextDocs` in `modules/index.ts`.

    Tests: `server/test/context-docs-routes.test.ts`, using `app.inject` with an overridden `contextDocs` fake. Cover:
    - non-uuid repo/agent/skill → 422;
    - duplicate paths → 422;
    - the fake's `NotFoundError` → 404 and `AppError('repo_not_ready', 409)` → 409 with the codes in the envelope;
    - `PUT /settings` with an invalid glob or a single cap key → 422 with the settings unchanged (inject GET after).
    - REQ: 07, 08, 20–23, 38, 39, 74
    - Skills: fastify-best-practices, onion-architecture
    - Depends on: 10 · Track: server
12. **S8 Run injection.** In `modules/reviews/run-executor.ts` `runOneAgent`:
    - **Before `reviewPullRequest`:** call `this.container.contextDocs.resolveForRun({ workspaceId, repo: { id: repo.id, owner: repo.owner, name: repo.name, clonePath: repo.clonePath }, agentId: agent.id, agentName: agent.name, changedPaths: diff.files.map(f => f.path) })` inside try/catch. An error writes an info line and sends no project context. Write `logLines` via `runLog.info`. Keep the result in a variable visible to the catch block (REQ-78).
    - **Engine call:** pass `...(pc.bodies.length > 0 ? { specs: pc.bodies } : {})` (REQ-48/62).
    - **Success trace:**
      - `project_context: pc.trace` only when non-null;
      - `specs_read`: intent `specsRead` ∪ paths with status `injected`/`truncated`, first occurrence kept (REQ-65);
      - `prompt_tokens.specs` stays as computed by `withPromptTokens`.
    - **Failure trace:** `traceFromBuffer` gains an optional `projectContext?: ProjectContextTrace` argument, which the catch block passes when resolution ran (REQ-78).
    - Also pass `pc.bodies` previews only in the verbose `PromptLog` path, never in info logs (REQ-71).

    Tests: `server/test/run-executor-project-context.test.ts` (hermetic), extending the pattern of existing executor tests. If none is hermetic, use `ContainerOverrides` with `MockLLMProvider`, a fake `contextDocs` and a fake `repoIntel`. Cover:
    - the user prompt has `## Project context` with one `<untrusted source="spec-N">` per doc, each starting with `path: <path>`;
    - no docs → `assembly.specs === null` and the user prompt equals the baseline run;
    - a failing LLM → the stored trace contains `project_context`;
    - `specs_read` union without duplicates;
    - the facade is called once per run (REQ-54);
    - the existing `server/test/skills.it.test.ts` still passes.
    - REQ: 06, 54, 56, 57, 60–64, 65, 71, 78
    - Skills: onion-architecture
    - Depends on: 10 · Track: server

**Client track (wave 1)**
13. **K1 Data layer.**
    - `client/src/lib/hooks/context-docs.ts`:
      - `useContextDocs(repoId)` (key `['context-docs', repoId]`; `retry: false` on 409);
      - `useContextDocContent(repoId, path)`;
      - `useAgentContextDocs(agentId, repoId)` / `useSetAgentContextDocs(agentId, repoId)`;
      - `useSkillContextDocs` / `useSetSkillContextDocs`.
      - Mutations use optimistic `onMutate` `setQueryData`, rollback `onError`, and invalidate `['context-docs', repoId]` (the used-by counts) on settle.
      - `useRefreshContextDocs(repoId)` calls the existing `useResyncRepoIntel(repoId)`, then refetches `useContextDocs` every 2 s until `clone_sha` differs from the value before refresh or 30 s pass (REQ-31, REQ-72).
    - Export from `lib/hooks/index.ts`.
    - Remove `useContextFiles`/`useReindexContext` and their now-unused imports from `lib/hooks/core.ts` (R1).
    - `client/src/lib/context-docs.ts` (cross-feature pure):
      - `CATEGORY_COLORS` (specs blue, docs green, insights amber per design);
      - `shortenPath(path, max)`;
      - `settingsWithContextDefaults(settings)` returning the three effective values from `Settings` (defaults when absent);
      - `relativeAgo(iso, now)`, unless an existing helper is promoted from `app/repos/[repoId]/pulls/helpers.ts` (promote, don't import across routes).
    - Tests: `client/src/lib/context-docs.test.ts`; a hooks test for the refresh polling stop condition (fetch mocked, fake timers).
    - REQ: 30, 31, 47, 72, 76
    - Skills: frontend-ui-architecture, react-best-practices, react-testing-library
    - Depends on: contract track · Track: client
14. **K2 Nav + Project Context page.**
    - Add `{ key: "context", label: "Project Context", icon: "FileText", href: "/repos/:repoId/context" }` to the `WORKSPACE` group in `client/src/vendor/ui/nav.ts`.
    - New `client/src/app/repos/[repoId]/context/page.tsx` renders `ProjectContextView`.
    - `_components/ProjectContextView/` contains:
      - `ProjectContextView.tsx`: crumb `[{ label: activeRepo.full_name }, { label: t('title') }]`;
      - `helpers.ts`: `groupByCategory`, `filterDocs(name|path)`, `footerStats(docs)`;
      - `_components/DocList`: grouped rows, filter input, `shortenPath` + `title` tooltip, truncated notice;
      - `_components/DocPreview`: `Markdown` from `@devdigest/ui`, which already drops raw HTML, `javascript:` and remote images; tokens; "Used by N agents";
      - a footer with "Indexed: N files · T tokens total · last X ago" from `synced_at`;
      - a refresh button wired to `useRefreshContextDocs`.
    - States:
      - no active repo (`repoId === "_"` or no `activeRepo`) → select-repo prompt;
      - loading skeleton;
      - error + retry;
      - 409 → "repository not cloned yet";
      - zero docs → empty state listing `globs`.
    - No edit, create, folder or upload controls.
    - Design: `specs/2026-12-03-project-context.design.md` Screen 1 (three columns; the "78 COVERAGE" gauge and the Preview/Edit control are omitted per NON-01/NON-02).
    - Tests: `ProjectContextView.test.tsx`. Cover:
      - grouping + filter;
      - tooltip;
      - preview with a raw `<script>`/`<img src=http…>` markdown not executed or loaded;
      - footer text;
      - refresh posts `/resync`;
      - every empty/error state;
      - the truncated notice;
      - no edit/upload buttons.
    - REQ: 14–17 (display), 24–34, 70
    - Skills: frontend-ui-architecture, next-best-practices, react-testing-library
    - Depends on: 13 · Track: client
15. **K3 Shared picker + agent Context tab.**

    New `client/src/components/context-docs-picker/`:
    - `ContextDocsPicker.tsx`, props: `docs`, `attached`, `onChange(paths)`, `caps`, `inherited?`, `header` slot.
    - Rows: drag handle (DnD as in `SkillsTab`, `e.dataTransfer?.`), checkbox, name, folder, category tag, Preview (opens a `Modal` with `Markdown` via `useContextDocContent`), and tokens per row.
    - Attached paths missing from `docs` get a "Not found in repo" badge, a Detach action and 0 tokens.
    - A filter box and a footer "≈ T tokens".
    - `helpers.ts`:
      - `attachedTotal(docs, ownPaths, inheritedPaths)`: dedupe by path; missing paths → 0;
      - `capWarnings(docs, paths, caps)`: names `max_doc_tokens`/`max_run_tokens` and says which docs are cut or which are skipped from position k on;
      - `serializesAs(paths)`: `## Project context` + `- <path>` lines.
    - `index.ts`.

    Agent page:
    - `agents/[id]/page.tsx`: add `"context"` to `VALID_TABS`.
    - `AgentEditor/constants.ts`: add `{ key: "context", labelKey: "editor.tabs.context", icon: "FileText" }`.
    - `AgentEditor.tsx`: render `ContextTab` for `"context"`.
    - New `AgentEditor/_components/ContextTab/`, which uses `useActiveRepo`, `useContextDocs`, `useAgentContextDocs` and `useSetAgentContextDocs`:
      - badge "X of Y attached";
      - order hint;
      - the read-only inherited list below with the skill name;
      - the total = own + inherited deduped;
      - the map-reduce/auto note when `agent.strategy !== 'single-pass'`;
      - no-repo and 409 states.
    - Every tick, untick or reorder sends the full ordered list (PUT).
    - Design: Screen 2.
    - Tests:
      - `context-docs-picker/helpers.test.ts`: totals with dedupe, missing → 0, warnings at lowered caps, serializesAs;
      - `ContextTab.test.tsx`: tick → PUT body is the full list and the total updates before the fetch resolves; reorder by DnD; a not-found badge + Detach; inherited rows read-only; strategy note; cap warning from list caps.
    - REQ: 36, 43, 44, 46, 47, 49–53, 68, 70
    - Skills: frontend-ui-architecture, react-best-practices, react-testing-library
    - Depends on: 13 · Track: client
16. **K4 Skill Context tab.**
    - `SkillPanel/constants.ts`: `PanelTab` adds `"context"`; `TABS` order is config, context, preview, versioning (design Screen 3).
    - `SkillPanel.tsx`: render it.
    - New `SkillPanel/_components/ContextTab/` using `ContextDocsPicker`: badge "N attached", the inherit hint, total, warnings, and a "Serializes as" box from `serializesAs`.
    - Tests: `ContextTab.test.tsx`: tick → PUT `/skills/:id/context-docs?repoId=`; the serializes box lists the paths in order with `## Project context`.
    - REQ: 36, 45–47, 49–52
    - Skills: frontend-ui-architecture, react-testing-library
    - Depends on: 15 · Track: client
17. **K5 Settings section.**
    - `nav.ts`: add `{ key: "project-context", label: "Project Context" }` to `SETTINGS_SECTIONS`.
    - `SettingsView/constants.ts`: add `SECTION_PROJECT_CONTEXT`; `SettingsView.tsx` renders the section.
    - New `_components/SettingsProjectContext/`:
      - a glob list editor (add/remove rows, ≤ 10), two integer inputs, each with "Default: …";
      - Save sends all three keys in one PUT;
      - "Reset to defaults" PUTs the three defaults from the shared constants;
      - a 422 shows the server message and keeps the form values; local validation mirrors the shared schema via `safeParse` for inline errors.
    - Tests: `SettingsProjectContext.test.tsx`: defaults shown when GET lacks the keys; save body; reset body; 422 error shown.
    - REQ: 04, 05, 07, 08, 74
    - Skills: frontend-ui-architecture, zod, react-testing-library
    - Depends on: 13 · Track: client
18. **K6 Run drawer.**
    - `RunTraceDrawer/helpers.ts` `specsReadWithSource(trace)`: `attached` for paths in `project_context.docs` with status injected/truncated, `intent` for the remaining `specs_read`, each path once.
    - `TraceBody.tsx` renders the tag chips.
    - The specs `PromptBlock` uses the label key `trace.prompt.specs` = "Project context — attached specs (untrusted)" and `tokens={trace.project_context?.tokens ?? pt?.specs}`. It stays rendered only when `prompt_assembly.specs != null`, so old traces omit it.
    - Tests: extend `RunTraceDrawer.test.tsx`: tags; row label + token count after expanding Prompt assembly; no row for a trace without specs.
    - REQ: 65, 66
    - Skills: frontend-ui-architecture, react-testing-library
    - Depends on: 13 · Track: client
19. **K7 Messages.** Messages for K2–K6:
    - rewrite `client/messages/en/context.json` (page, picker, empty states, footer, warnings; nothing about editing, re-index or `.devdigest/specs/`, R1);
    - add `editor.tabs.context` to `agents.json`, `detail.tabs.context` to `skills.json`, the project-context section to `settings.json`, and the specs label + `attached`/`intent` tags to `runs.json`.
    - Each K-step adds its keys; this step only ensures no literal user-facing string remains.
    - REQ: 70, 76
    - Depends on: 14–18 · Track: client

## Parallel tracks
| Track | Steps | Boundaries (globs it may change) | Wave |
|---|---|---|---|
| contract | 1–4 | `server/src/vendor/shared/**`, `client/src/vendor/shared/**`, `server/test/context-docs-contracts.test.ts` | 0 |
| server | 5–12 | `server/package.json`, `server/pnpm-lock.yaml`, `server/src/db/**` (migrations only via `db:generate`), `server/src/platform/{container,contained-read,contained-walk}.ts`, `server/src/modules/context-docs/**`, `server/src/modules/index.ts`, `server/src/modules/reviews/run-executor.ts`, `server/test/**` except `server/test/context-docs-contracts.test.ts` | 1 |
| client | 13–19 | `client/src/**` except `client/src/vendor/shared/**`, `client/messages/**` | 1 |

Server and client meet only through the contract (the HTTP table above). The client calls the existing `POST /repos/:id/resync` and `GET/PUT /settings` as already shipped. The `mcp` and `core` tracks are not used.

## Agent handoffs
Run `/sdd-run plan=specs/2026-12-03-project-context.plan.md` in a new chat.

## Verification
- `sh .claude/scripts/checks.sh --changed` (repo root).
- `cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'`
- `cd server && HOME=<empty dir> OPENAI_API_KEY= OPENROUTER_API_KEY= GITHUB_TOKEN= pnpm exec vitest run .it.test`. This needs Docker; with Rancher Desktop set `DOCKER_HOST`/`TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE` as in server INSIGHTS.
- `cd server && pnpm typecheck`; `cd client && ./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/vitest run` (INSIGHTS pnpm workaround).
- Migration: confirm the generated file exists under `server/src/db/migrations/`. Applying it (`cd server && pnpm db:migrate`) is manual and done by the user.
- `git diff --stat` shows no change to `server/src/modules/settings/routes.ts` (REQ-74) or `server/src/adapters/tokenizer/index.ts` (REQ-79), and none in `reviewer-core/`.

## Risks & constraints
- **Contract drift.** Both `vendor/shared` copies must end identical for the touched files. The contract track compares them after editing.
- **Boundaries.**
  - `settings/routes.ts` and `pulls/routes.ts` have old violations; do not edit them.
  - The new `service.ts`/`routes.ts`/`helpers.ts` must not import `drizzle-orm` or `db/*`.
  - `helpers.ts` must not import `repository.ts`.
  - `picomatch` in `helpers.ts` is allowed (not an SDK in `depcruise-boundaries.cjs`).
- **Token equality (REQ-48).** List counts use label `spec-0` while the run uses `spec-N`. The S4 test with the real tokenizer guards that both are equal. If it fails, count both sites with the run index unknown → raise it to the user rather than changing reviewer-core.
- **Map-reduce.** Specs are sent with every chunk, so real prompt cost is per-chunk. This is surfaced only by the REQ-53 note.
- **Refresh sync.** `/resync` also runs an incremental repo-intel reindex (existing behaviour). Polling stops after 30 s even if the clone did not move (unchanged sha or no handler).
- **Settings partial update.** A PUT carrying only one cap is now a 422 (REQ-74). The existing client sections (`SettingsModels`) do not send cap keys, so they are unaffected.
- **Security.**
  - Globs are validated at the edge, and every read goes through `readContainedFile` (realpath containment) in addition to the non-following walk.
  - Document text appears only inside `<untrusted>` blocks under `INJECTION_GUARD`; there is no keyword scanning.
  - `security-reviewer` applies (filesystem walk, prompt input).
- **Flaky existing test.** `skills.it.test.ts` is flaky (trace read before save); do not chase it as a regression.
- **Spec vs code.** The spec says refresh advances clones via `/repos/:id/refresh`; the code does it via `/resync`. Record this in server INSIGHTS at session end (main session).
- **Files outside the tracks** (main session, at the end): `specs/README.md` index entry if that README lists specs; `INSIGHTS.md` entries.

## Open questions
None.
