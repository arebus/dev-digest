# Spec: Onboarding Tour
Spec ID: SPEC-2026-12-03-onboarding-tour
Status: draft
Supersedes: None
Modules: client, server, mcp

## Problem and user
A developer who joins an unfamiliar repository has no first-day map of it: what the pieces are, which
files matter, how to start it locally, what to read first and what to try first. DevDigest already
indexes the repository (repo-intel: file rank, import graph, repo map), but nothing turns that index
into a guided tour. The user is a developer (or the operator onboarding one) who opens Workspace →
Onboarding Tour for the active repository. Milestone M5 in the README roadmap ("Onboarding
generator").

Design: [2026-12-03-onboarding-tour.design.md](2026-12-03-onboarding-tour.design.md) (pasted notes
plus a transcription of 2 screenshots of the page for `acme/payments-api`; the First tasks card is
not in the design).

Code reality this spec builds on:
- A DB table `onboarding` already exists: `repo_id` (primary key, references `repos`, cascade on
  delete), `json` (jsonb), `generated_at`. One tour per repository, no history. It has no reader or
  writer today.
- A shared contract `Onboarding { sections: [{ kind, title, body, diagram (mermaid, nullish), links }] }`
  exists in `contracts/knowledge.ts` in both `vendor/shared` copies and has no consumer.
- A prompt template `server/src/prompts/onboarding.system.md` exists (structured JSON, grounding on
  provided facts, mermaid `flowchart` rules, `{{language}}` placeholder). No language setting exists
  in the settings contract; the client ships only the `en` locale.
- The feature model id `onboarding` ("Onboarding Tour") exists in `FEATURE_MODELS`; the provider and
  model are resolved with `resolveFeatureModel(container, workspaceId, 'onboarding')`.
- The repo-intel facade offers `getIndexState`, `getTopFilesByRank` (tests, configs and migrations
  filtered out), `getCriticalPaths` (dependency chains from top-ranked files), `getRepoMap` and
  `getFileRank`. With repo-intel off or no index they return empty or degraded results without an
  error, and a `partial` index is reported with `degraded: false`. The state must therefore be read
  from `getIndexState` (`status`, `lastIndexedSha`, `filesIndexed`).
- Only `POST /repos/:id/resync` advances the clone's working tree. The seeded `acme/payments-api`
  has no clone.
- Client: `/onboarding` is the "add repository" screen, not this feature. `activeKeyFor` currently
  maps any path containing `/onboarding` to the `onboarding-tour` sidebar key. No in-app file viewer
  exists; `lib/github-urls.ts` builds `github.com/<owner>/<repo>/blob/<sha>/<path>` links.
- Similar LLM generation (`POST /repos/:id/conventions/extract`) is a synchronous request limited
  to 5 per minute.
- MCP exposes `get_blast_radius`, `get_conventions`, `get_findings`, `list_agents` and
  `run_agent_on_pr`. `mcp/CLAUDE.md` states "Exactly five tools" (see Open questions).

## Goals / Non-goals
Goals
- Generate, on demand, a per-repository tour with five sections: Architecture overview, Critical
  paths, How to run locally, Guided reading path, First tasks.
- Hybrid generation: the server chooses critical paths and the reading path deterministically
  from repo-intel; an LLM writes the one-line reasons, the architecture prose and its mermaid
  diagram, the run commands and 3–5 first tasks.
- Never invent a file: every file path the tour shows exists in the repository clone at the
  tour's commit.
- When the index is not usable or the LLM call does not give a valid result, still show an honest,
  deterministic skeleton built without the LLM, with a banner that names the reason.
- Show the tour as stale when the index has moved since it was generated.
- Share the tour as a deep link or as Markdown, and expose the stored tour read-only through MCP.

Non-goals
- Automatic generation on page open or after an index refresh (generation is always an explicit
  click).
- Tour history or versions (one stored tour per repository, overwritten).
- An in-app file viewer (Open goes to GitHub).
- Publishing or hosting a shared tour; Share link copies a local URL or exports Markdown.
- GitHub issues as first tasks ("good first issue" lookup).
- Executing any run command from DevDigest.
- Editing the tour text by hand.
- Background jobs or SSE progress for generation.
- A language setting (the tour is written in English, see Open questions).
- A clone or index for the seeded demo repository.

## User stories
- US-1: As a new developer, I open Onboarding Tour for the active repository and read a short
  architecture overview with a diagram, so I know how the pieces connect.
- US-2: As a new developer, I see the critical files with one-line reasons and open any of them on
  GitHub at the exact commit the tour describes.
- US-3: As a new developer, I copy the local run commands one by one.
- US-4: As a new developer, I follow a numbered reading path and pick one of 3–5 first tasks.
- US-5: As an operator, I generate or regenerate the tour with one click and see when the tour is
  older than the index.
- US-6: As an operator, when the index is missing or incomplete or the model fails, I still get a
  skeleton tour and a clear statement of what is missing and why.
- US-7: As a developer, I share a link to a section or export the whole tour as Markdown.
- US-8: As a Claude Code user, I read the stored tour through the MCP tool `get_onboarding_tour`.

## Acceptance criteria (EARS)

Generation API (server)
- AC-01: КОЛИ the client requests generation for a repository, the system (shall) build a tour,
  store it as that repository's only tour when AC-12 allows, and return the resulting stored tour
  together with the outcome of this attempt.
- AC-02: ЯКЩО the repository id is not a uuid, ТОДІ the system (shall) answer 422; ЯКЩО the
  repository is not in the caller's workspace, ТОДІ the system (shall) answer 404.
- AC-03: ЯКЩО the repository has no clone, ТОДІ the system (shall) answer a generation request with
  409 `repo_not_ready` and leave any stored tour unchanged.
- AC-04: ЯКЩО a generation for the same repository is already in progress, ТОДІ the system (shall)
  answer 409 `generation_in_progress` without starting a second one.
- AC-05: The system (shall) accept at most 5 generation requests per minute per client and answer
  429 beyond that.
- AC-06: КОЛИ the stored tour is requested, the system (shall) return the stored tour (or none)
  together with the repository's readiness: whether it is cloned, the index status, the number of
  indexed files, the current index sha, and whether the stored tour is stale.
- AC-07: The system (shall) mark a stored tour as stale when the repository's current
  `lastIndexedSha` is non-empty and differs from the index sha stored with the tour.

Tour content (server)
- AC-08: The system (shall) store with every tour its mode (`full` or `skeleton`), its status
  reasons, the generation time, the clone commit sha at generation, the index sha at generation
  (empty when there was no index), the number of indexed files, and the model used (none for a
  skeleton).
- AC-09: The system (shall) choose the Critical paths files from the repository's top-ranked files
  (at most 8) and the Guided reading path files from the repository's dependency chains, de-duplicated
  in chain order (at most 10), without asking the LLM which files to include.
- AC-10: ПОКИ the tour is generated in `full` mode, the system (shall) have the LLM write the
  architecture prose (markdown), an optional mermaid diagram, one reason per critical path, one
  "why read this" line per reading-path file, up to 10 run commands and 3–5 first tasks, each task
  with a title, a one-line why, 1–3 files and a difficulty of `easy` or `medium`.
- AC-11: The system (shall) drop every LLM-supplied file path that does not exist as a regular file
  inside the clone at the tour's commit, (shall) drop a first task left with no valid file, and
  (shall) drop a reason or "why" line whose path is not in the server-chosen list.
- AC-12: The system (shall) apply these storage rules: a `full` result always replaces the stored
  tour; a `skeleton` result replaces a stored `skeleton` tour or fills an empty slot, but (shall)
  never replace a stored `full` tour.
- AC-13: ЯКЩО a `skeleton` result was not stored because a `full` tour exists, ТОДІ the system
  (shall) return the stored `full` tour with an attempt outcome of `skeleton` and the attempt's
  status reasons.
- AC-14: ЯКЩО repo-intel is disabled, the repository has no index (`lastIndexedSha` empty), or the
  index status is `partial`, `failed` or `degraded`, ТОДІ the system (shall) generate a `skeleton`
  tour without calling the LLM and record the reason as `flag_off`, `index_missing`,
  `index_partial` or `index_failed`.
- AC-15: ЯКЩО no LLM key or provider is configured for the `onboarding` feature model, the LLM
  call fails or times out, or its output does not parse against the tour contract, ТОДІ the system
  (shall) generate a `skeleton` tour and record the reason as `llm_not_configured`, `llm_failed` or
  `llm_invalid_output`.
- AC-16: ПОКИ a tour is generated in `skeleton` mode, the system (shall) fill each section only
  from deterministic sources: top-ranked files and dependency chains where the index has them, the
  top-level folders and detected manifests for the architecture section (no diagram), run commands
  derived from lockfiles, manifest scripts, compose files and `.env.example`, and an empty First
  tasks section.
- AC-17: The system (shall) give every section that ends up with no content a note that says why
  (for example "needs the index" or "needs the model") instead of omitting the section.
- AC-18: The system (shall) keep a mermaid diagram only if it is at most 4,000 characters, begins
  with `flowchart` or `graph`, and contains no code fence; otherwise it (shall) store no diagram.
- AC-19: The system (shall) keep only run commands that are a single line of at most 200 characters,
  and (shall) cap critical paths at 8, run commands at 10, reading-path files at 10 and first tasks
  at 5.
- AC-20: The system (shall) send repository file text to the LLM only inside untrusted blocks with
  the injection guard appended to the system prompt, and (shall) never place repository text in a
  prompt-log preview.
- AC-21: The system (shall) write the tour's prose in English and keep code identifiers, paths,
  package names and commands verbatim.

Onboarding Tour page (client)
- AC-22: The system (shall) show an "Onboarding Tour" item in the sidebar Workspace group between
  Pull Requests and Project Context that opens `/repos/<repoId>/tour` for the active repository,
  with the breadcrumb `<owner>/<repo> > Onboarding Tour`.
- AC-23: The system (shall) highlight the "Onboarding Tour" sidebar item on the tour route and
  (shall) not highlight it on the add-repository screen `/onboarding`.
- AC-24: ПОКИ no repository is active, the system (shall) show a prompt to select a repository.
- AC-25: ЯКЩО the repository has no stored tour, ТОДІ the system (shall) show an empty state with a
  "Generate tour" button that names the model in use, and (shall) not start a generation on page
  open.
- AC-26: ЯКЩО the repository has no clone, ТОДІ the system (shall) show a "repository not cloned
  yet" empty state with the generate action disabled.
- AC-27: The system (shall) show the header "Onboarding for <repo name>" and the subtitle
  "Generated from index of N files at <short sha> · generated X ago", where N is the stored number
  of indexed files and X is the time since generation.
- AC-28: The system (shall) show the "ON THIS PAGE" list with the five section anchors, keep it
  visible while scrolling and highlight the section currently in view.
- AC-29: The system (shall) show the five sections as collapsible cards in the order of AC-28, all
  expanded on page load.
- AC-30: The system (shall) render the architecture prose as markdown without raw HTML, scripts or
  remote images.
- AC-31: The system (shall) render the mermaid diagram on the client with mermaid's strict security
  level and no HTML labels.
- AC-32: ЯКЩО the diagram fails to parse or render, ТОДІ the system (shall) show its source in a
  code block with a note that it could not be rendered, and (shall) keep the rest of the page
  working.
- AC-33: КОЛИ the user clicks a diagram node whose label exactly equals a file path shown elsewhere
  in the tour, the system (shall) open that file as in AC-34.
- AC-34: КОЛИ the user clicks Open on a critical path (or a path in the reading path or first
  tasks), the system (shall) open in a new tab the GitHub blob of that path at the tour's commit sha.
- AC-35: The system (shall) show each run command as plain monospace text with its number and a copy
  button, and (shall) show "Copied" for about 2 seconds after a copy.
- AC-36: The system (shall) show the reading path as a numbered list of paths with their "why"
  lines, and first tasks as rows with title, why, difficulty tag and their files.
- AC-37: The system (shall) shorten long paths in the middle and show the full path in a tooltip.
- AC-38: КОЛИ the user clicks Regenerate, the system (shall) keep the current tour visible with a
  progress indicator until the request finishes, then show the returned tour.
- AC-39: ЯКЩО a generation request fails (409, 429, network or server error), ТОДІ the system
  (shall) show an inline error naming the cause and keep the current tour.
- AC-40: ПОКИ the shown tour is in `skeleton` mode, the system (shall) show a banner that says the
  tour is a skeleton built without the model or index and names every status reason, and, for an
  index reason, (shall) offer a Resync action.
- AC-41: ЯКЩО the last generation attempt returned a `skeleton` outcome while a `full` tour was kept,
  ТОДІ the system (shall) show a notice that the regeneration fell back, with its reasons, and that
  the previous tour from X ago is shown.
- AC-42: ПОКИ the stored tour is stale, the system (shall) show a banner "Index has moved since this
  tour was generated (<old short sha> → <new short sha>)" with a Regenerate action.
- AC-43: КОЛИ the user chooses "Copy link" in the Share split button, the system (shall) copy the
  tour page URL, including the anchor of the section in view, to the clipboard.
- AC-44: КОЛИ the user chooses "Copy as Markdown" or "Download Markdown", the system (shall)
  produce one Markdown document with the five sections, the diagram as a fenced `mermaid` block, the
  commit sha and generation time.
- AC-45: ПОКИ the tour is loading, the system (shall) show a loading state; ЯКЩО loading fails, ТОДІ
  the system (shall) show an error with a retry action.
- AC-46: The system (shall) show the note of every section without content (AC-17) inside that
  section's card.

MCP
- AC-47: КОЛИ an MCP client calls `get_onboarding_tour` with a repository `owner/name`, the system
  (shall) return the stored tour and its readiness, the same data as the stored-tour API.
- AC-48: ЯКЩО the repository has no stored tour, ТОДІ `get_onboarding_tour` (shall) return no tour
  and a hint to generate it in the DevDigest UI, and (shall) never start a generation.
- AC-49: ЯКЩО the repository is unknown, ТОДІ `get_onboarding_tour` (shall) return the same error
  shape as the other MCP read tools.

## Edge cases
| Edge case | AC |
|---|---|
| Non-uuid repo id, repo of another workspace | AC-02 |
| Repo not cloned (seeded `acme/payments-api`) | AC-03, AC-26 |
| Two Regenerate clicks at once | AC-04 |
| Rate limit hit | AC-05, AC-39 |
| Repo-intel flag off | AC-14, AC-40 |
| Repo never indexed (`lastIndexedSha` empty) | AC-14, AC-16, AC-40 |
| Partial index reported as `degraded: false` by the facade | AC-14, AC-40 |
| Index failed or degraded | AC-14, AC-40 |
| No LLM key for the onboarding feature model | AC-15, AC-40 |
| LLM error or timeout | AC-15, AC-40 |
| LLM output invalid against the contract | AC-15 |
| LLM invents a file path | AC-11 |
| LLM gives a reason for a file the server did not choose | AC-11 |
| First task whose files are all invalid | AC-11 |
| LLM failure while a good tour exists | AC-12, AC-13, AC-41 |
| Skeleton result when only a skeleton is stored | AC-12 |
| Section with no data (no index, no model, no manifests) | AC-16, AC-17, AC-46 |
| Index advanced after generation | AC-07, AC-42 |
| Never generated | AC-25 |
| Invalid, oversized or fenced mermaid | AC-18, AC-32 |
| Mermaid that parses on the server but fails in the browser | AC-32 |
| Mermaid with click handlers or HTML in labels | AC-31 |
| Markdown with raw HTML, scripts, remote images | AC-30 |
| Multi-line or very long command | AC-19 |
| Many items | AC-09, AC-19 |
| Long paths | AC-37 |
| No active repository | AC-24 |
| Page load failure | AC-45 |
| Add-repo route `/onboarding` highlighting the tour item | AC-23 |
| Repository deleted | existing cascade of the `onboarding` table; AC-02 afterwards |
| MCP call for a repo without a tour, or an unknown repo | AC-48, AC-49 |
| Instructions hidden in README or source files | AC-20 |

## Module interactions
- client tour page `/repos/[repoId]/tour` → `GET /repos/:id/onboarding` (stored tour + readiness,
  AC-06) and `POST /repos/:id/onboarding/generate` (AC-01, rate-limited 5/min), through hooks in
  `client/src/lib/hooks`. The Resync action uses the existing `POST /repos/:id/resync`, then
  refetches the GET.
- client sidebar: new nav item in `vendor/ui` nav (Workspace group, between Pull Requests and
  Project Context); `activeKeyFor` maps the `/tour` route to `onboarding-tour` and no longer maps
  `/onboarding`.
- client new dependency `mermaid` (diagram rendering, strict security level, client-only); markdown
  rendering reuses the safe renderer of Project Context (no raw HTML).
- server new plugin `modules/onboarding` (routes → service → repository, own plugin file),
  registered in `modules/index.ts`:
  - reads the repo-intel facade only: `getIndexState`, `getTopFilesByRank`, `getCriticalPaths`,
    `getRepoMap`;
  - reads key files (README, manifests, lockfiles, compose files, `.env.example`) and checks path
    existence only through `readContainedFile` / contained reads inside the clone;
  - reads the clone HEAD sha through the git adapter;
  - calls the LLM through the container with `resolveFeatureModel(..., 'onboarding')` and a
    standalone structured completion that appends `INJECTION_GUARD` and wraps repo text with
    `wrapUntrusted`; the prompt is the existing `server/src/prompts/onboarding.system.md`, adapted
    to the typed sections;
  - owns the existing `onboarding` table. The sha, mode and reasons are stored inside `json`, so no
    migration is required; if the plan prefers columns, the migration comes from `pnpm db:generate`.
  - keeps an in-process per-repository lock for AC-04.
- Contracts (zod) in BOTH `server/src/vendor/shared` and `client/src/vendor/shared`
  (`contracts/knowledge.ts`): the generic `Onboarding`/`OnboardingSection`/`OnboardingLink` are
  replaced by a typed `OnboardingTour` with: `mode` (`full` | `skeleton`), `status_reasons`
  (enum `flag_off`, `index_missing`, `index_partial`, `index_failed`, `llm_not_configured`,
  `llm_failed`, `llm_invalid_output`), `generated_at`, `commit_sha`, `index_sha`, `files_indexed`,
  `model` (nullable), and sections `architecture` { `body` markdown, `diagram` mermaid nullable (the
  name and semantics kept from the old contract), `note` }, `critical_paths` [{ `path`, `reason` }],
  `run_steps` [{ `command` }], `reading_path` [{ `path`, `why` }], `first_tasks` [{ `title`, `why`,
  `files`, `difficulty` }], each list section with an optional `note`. Response wrappers:
  `OnboardingTourResponse` { `tour` nullable, `readiness` } and `OnboardingGenerateResponse`
  { `tour`, `attempt` { `outcome`, `status_reasons` } }. Diff both copies first; they have
  drifted.
- mcp new tool `get_onboarding_tour` (read-only annotations, input `repo` as `owner/name`) →
  resolver → `GET /repos/:id/onboarding`; the description goes in `src/descriptions.ts` and needs
  the user's approval of its text.
- Data ownership: the tour JSON belongs to the server DB (`onboarding` table). File text stays in
  the clone and is never stored, only derived prose and paths are.

## Non-functional requirements
- A full generation finishes within 90 s on a local machine for a repository with 10,000 indexed
  files; a skeleton generation within 5 s.
- `GET /repos/:id/onboarding` responds within 300 ms (stored row plus index state; no LLM, no
  file walk).
- The LLM input is bounded: the repo map at its default budget plus at most 8 key-file excerpts of
  at most 2,000 tokens each.
- The diagram is asked to have at most 12 nodes (prompt rule only; AC-18 enforces the size limit).
- Tests are hermetic: LLM, git and repo-intel are mocked (`adapters/mocks.ts`); DB-backed tests are
  `*.it.test.ts`; the client mocks `fetch` and `mermaid`.
- All user-facing strings live in `client/messages/en/*.json`.
- Generation logs the outcome, mode, reasons and item counts, never file text.

## Inputs and provenance
| Input | Source | Trust |
|---|---|---|
| Ranked files, dependency chains, repo map | repo-intel index built from the clone | untrusted (derived from repo content) |
| Index state, `lastIndexedSha`, `filesIndexed` | repo-intel `getIndexState` | trusted (derived) |
| README, manifests, lockfiles, compose files, `.env.example` text | repository clone | untrusted |
| File paths | repository clone / index | untrusted |
| Clone commit sha | git adapter | trusted (derived) |
| Architecture prose, diagram, reasons, commands, first tasks | LLM output | untrusted |
| Feature model choice | workspace settings (`feature_models.onboarding`) | trusted |
| LLM API key | SecretsProvider | secret |
| Repository full name for GitHub links | DB (`repos`) | trusted |
| MCP `repo` argument | MCP client | untrusted until resolved |

## Untrusted inputs
- Repository text (README, manifests, source excerpts, paths) is sent to the LLM only inside
  `wrapUntrusted` blocks with `INJECTION_GUARD`; no keyword scanning (AC-20).
- LLM output is untrusted: every path is checked against the clone, reasons only attach to
  server-chosen files, sizes and counts are capped, and an output that fails the contract becomes a
  skeleton (AC-11, AC-15, AC-18, AC-19).
- Run commands are untrusted text: shown and copied only, single-line and length-capped, never
  executed by DevDigest (AC-19, AC-35).
- Markdown is rendered without raw HTML, scripts or remote images (AC-30).
- Mermaid is rendered with strict security (no click callbacks, no HTML labels); parse failures fall
  back to a code block (AC-31, AC-32).
- GitHub links are built only from the stored repository full name, the stored commit sha and a
  path that passed AC-11, with each path segment URL-encoded (AC-34).
- Repository text never enters prompt-log previews or server logs (AC-20, NFR).

## Open questions
Defaults and assumptions taken (confirm or override at approval):
- Storage on fallback (user's stated lean, adopted): a `skeleton` never replaces a stored `full`
  tour; the page then shows the kept tour with a fallback notice (AC-12, AC-13, AC-41).
- A `partial` index produces a skeleton (the user's Q3 answer lists partial with missing and
  failed), even though a partial index still has some rank data. The skeleton uses whatever
  repo-intel returns.
- No clone → 409 `repo_not_ready` and an empty state (AC-03, AC-26), not a skeleton: without a
  clone there is no file to ground on.
- The attempt outcome is returned only in the POST response; after a page reload, only the stored
  tour and its own status reasons are shown.
- Language: no language setting exists, so `{{language}}` is fixed to English. Is a setting
  wanted later?
- Generation is never automatic, including the skeleton (AC-25).
- The sha, mode and reasons are stored inside the existing `json` column (no migration).
- MCP tool count: `mcp/CLAUDE.md` says "Exactly five tools", and `get_onboarding_tour` makes six.
  The user accepted P9; the package rule and the user-approved `descriptions.ts` text need to be
  updated with the user's agreement (see Suggested edits outside scope in the report).
- Diagram node limit (12) is a prompt rule only; the server enforces size, not node count.
