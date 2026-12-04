# Spec: Project Context
Spec ID: SPEC-2026-12-03-project-context
Status: approved
Supersedes: None
Modules: client, server

## Problem and user
A reviewer agent only sees the diff, the PR text and repo-intel context. Project rules that live as
markdown in the repository (specs, docs, incident insights) never reach the prompt, so a review
cannot check a change against them. The user is a DevDigest operator who curates agents and skills
and wants to attach specific repository documents to an agent or a skill, see how many tokens each
adds, and verify in the run trace exactly what text was sent. The feature is deliberately small: it
is the first experiment showing whether a spec changes the reviewer's behaviour.

Design: [2026-12-03-project-context.design.md](2026-12-03-project-context.design.md) (transcription of
4 screens: Project Context page, agent Context tab, skill Context tab, run drawer).

Code reality this spec builds on:
- Agents and skills are workspace-scoped (no `repo_id`); documents belong to one repository.
- `reviewer-core` `assemblePrompt` already has an optional `specs` slot rendered as
  `## Project context`, one `<untrusted source="spec-N">` block per entry; the server never feeds it.
- `RunTrace.prompt_assembly.specs`, `prompt_tokens.specs` and `specs_read` exist; `specs_read` is
  currently filled only by the intent layer (spec files linked from PR text).
- Clones are shallow, on the default branch, and are advanced by `POST /repos/:id/refresh`;
  `readContainedFile` refuses symlink escapes and files over 2 MB.
- The seeded `acme/payments-api` repo has no clone.
- Non-secret preferences live in the `settings` table and are served by `GET/PUT /settings`; their
  known keys are the zod contract `SettingsKnown` (`vendor/shared/contracts/platform.ts`, both
  copies). The Settings page has sections under `/settings/[section]`.

## Goals / Non-goals
Goals
- List a repository's markdown documents found under search globs the user configures in Settings.
- Let the user configure the search globs and the per-document and per-run token caps in a
  "Project Context" Settings section.
- Attach an ordered set of documents to an agent or a skill for a given repository.
- Show, at the moment the user selects documents, how many tokens each document and the whole
  selection will add to every review run's prompt.
- Inject the attached documents as untrusted data into every review run of that agent on a PR of
  that repository, and show the exact injected text in the run trace.

Non-goals
- Editing, creating, uploading or deleting files and folders from the UI (Edit, +, new folder and
  upload controls are hidden).
- The "Coverage" gauge and chunk/embedding indexing of documents (the design's "1,240 chunks" is
  replaced by a token total, see AC-20).
- Reading documents from the PR head or via the GitHub API.
- MCP tools for project context.
- Retrieval (RAG) or automatic selection of documents.
- Attaching documents across repositories (an attachment is always for one repository).
- Per-repository globs or caps: the settings are workspace-wide in this iteration (possible future
  work).
- Configuring globs or caps through environment variables or server config files.
- `.mdx` or other markdown extensions.
- Seeding a clone for the demo repo `acme/payments-api`.

## User stories
- US-1: As an operator, I open Workspace → Project Context for the active repo and browse and preview
  all markdown documents found there, so I know what can be attached.
- US-2: As an operator, while I tick and order documents of the active repo on an agent's Context
  tab, I see each document's tokens and a running total, so I know before running how many tokens
  the review run will add.
- US-3: As an operator, on a skill's Context tab I attach documents that every agent using that skill
  inherits for that repo.
- US-4: As an operator, after a run I open the run drawer, see which specs were read, and expand
  "Project context — attached specs (untrusted)" to read the full text that was sent.
- US-5: As an operator, I learn when an attached file disappeared from the repo or did not fit the
  budget, instead of the run silently differing from what I configured.
- US-6: As an operator, I set in Settings → Project Context which folders are searched for documents
  and how many tokens a document and a run may use, and can reset them to the defaults.

## Acceptance criteria (EARS)

Document discovery (server)
- AC-01: The system (shall) treat as a project document every regular `.md` file in the repository's
  clone whose repository-relative path matches at least one configured search glob.
- AC-02: ЯКЩО the workspace has no stored search globs, ТОДІ the system (shall) use the single glob
  `**/{specs,docs,insights}/**/*.md`, matching at any depth.
- AC-03: ДЕ the workspace's Project Context settings store search globs, the system (shall) use
  exactly those globs instead of the default.

Project Context settings (server + client)
- AC-03a: The system (shall) show in Settings a "Project Context" section where the user can view
  and edit the search globs (a list), the per-document token cap and the per-run token cap, with
  each default shown next to its field.
- AC-03b: КОЛИ the user clicks "Reset to defaults" in that section, the system (shall) restore the
  globs `["**/{specs,docs,insights}/**/*.md"]`, the per-document cap 4,000 and the per-run cap
  12,000.
- AC-03c: КОЛИ the user saves the Project Context settings, the system (shall) apply them to the
  next document list request and the next run start, and (shall) leave runs in flight on the
  snapshot taken at their start (AC-40).
- AC-03d: ЯКЩО a saved glob list is empty or has more than 10 entries, or any glob is longer than
  200 characters, does not end with `.md`, contains a `..` segment, is absolute, or contains a
  backslash, ТОДІ the system (shall) reject the save with 422 and keep the previous values.
- AC-03e: ЯКЩО a saved per-document cap is not an integer from 500 to 20,000, a per-run cap is not
  an integer from 1,000 to 50,000, or the per-document cap is greater than the per-run cap, ТОДІ the
  system (shall) reject the save with 422 and keep the previous values.
- AC-03f: ЯКЩО a Project Context setting is unset or missing, ТОДІ the system (shall) use its
  default (globs `["**/{specs,docs,insights}/**/*.md"]`, per-document cap 4,000, per-run cap 12,000).
- AC-03g: The system (shall) apply the Project Context settings to every repository of the
  workspace.
- AC-03h: ЯКЩО a valid glob matches no file in the repository, ТОДІ the system (shall) return the
  documents matched by the other globs and no error.
- AC-04: The system (shall) exclude files under `node_modules`, `dist`, `build`, `coverage`, `.next`,
  `out`, `vendor` and `.git`, and (shall) never follow symbolic links.
- AC-05: The system (shall) assign each document the category `specs`, `docs` or `insights` equal to
  the deepest folder in its path that has one of those names.
- AC-06: The system (shall) return for each document its path, folder, category, size in bytes,
  token count and the number of agents that would receive it for this repository (directly or via a
  linked, enabled skill).
- AC-06a: The system (shall) return with the document list the effective search globs, the
  effective per-document cap and the effective per-run cap.
- AC-06b: The system (shall) never return a file whose resolved path lies outside the repository
  clone, whatever the configured globs.
- AC-07: The system (shall) return documents ordered by path and at most 500 of them, and (shall)
  flag the response as truncated when more matched.
- AC-08: ЯКЩО a matching file resolves outside the clone, is larger than 2 MB, is not valid UTF-8 or
  cannot be read, ТОДІ the system (shall) leave it out of the list.
- AC-09: ЯКЩО a document is empty or whitespace-only, ТОДІ the system (shall) list it with 0 tokens.
- AC-10: ЯКЩО the repository has no clone, ТОДІ the system (shall) answer the document list and
  document content requests with 409 `repo_not_ready`.
- AC-11: ЯКЩО the repository id is not a uuid, ТОДІ the system (shall) answer 422; ЯКЩО the
  repository is not in the caller's workspace, ТОДІ the system (shall) answer 404.
- AC-12: КОЛИ the content of a listed document is requested, the system (shall) return its full text.
- AC-13: ЯКЩО the content of a path that is not in the document list is requested, ТОДІ the system
  (shall) answer 404 `document_not_found` without reading the file.

Project Context page (client)
- AC-14: The system (shall) show a "Project Context" item in the sidebar Workspace group that opens
  the page for the active repository, with the breadcrumb `<owner>/<repo> > Project Context`.
- AC-15: ПОКИ no repository is active, the system (shall) show a prompt to select a repository
  instead of a document list.
- AC-16: The system (shall) show the document list grouped by category, with a filter on name and
  path, and long paths shortened with the full path in a tooltip.
- AC-17: КОЛИ the user selects a document, the system (shall) show its rendered markdown, its token
  count and "Used by N agents".
- AC-18: The system (shall) render document markdown without raw HTML, without executing scripts
  and without loading remote images.
- AC-19: The system (shall) offer no edit, create file, create folder or upload control on the page.
- AC-20: The system (shall) show a footer "Indexed: N files · T tokens total · last X ago", where N
  is the number of listed documents, T is the sum of their token counts, and X is the time since the
  repository clone was last synced.
- AC-21: КОЛИ the user clicks refresh, the system (shall) resync the repository clone and then
  reload the document list.
- AC-22: ПОКИ the list is loading, the system (shall) show a loading state; ЯКЩО loading fails, ТОДІ
  the system (shall) show an error with a retry action.
- AC-23: ЯКЩО the repository has no clone, ТОДІ the system (shall) show a "repository not cloned
  yet" empty state; ЯКЩО no document matches, ТОДІ the system (shall) show an empty state that names
  the active search globs.
- AC-24: ЯКЩО the list was truncated at 500, ТОДІ the system (shall) say so above the list.

Attachments (server + client)
- AC-25: The system (shall) store document attachments per (agent, repository) and per (skill,
  repository), each as an ordered list of document paths.
- AC-26: КОЛИ the user ticks, unticks or reorders a document on a Context tab, the system (shall)
  save the complete ordered list for that agent or skill and the active repository.
- AC-27: The system (shall) keep the attachments of one repository independent of every other
  repository.
- AC-28: ЯКЩО a save contains a path that is not in the repository's document list, or the same path
  twice, ТОДІ the system (shall) reject it with 422 and keep the previous list.
- AC-29: ЯКЩО the agent or skill is not in the caller's workspace, ТОДІ the system (shall) answer
  404; ЯКЩО an id is not a uuid, ТОДІ the system (shall) answer 422; ЯКЩО the repository has no
  clone, ТОДІ the system (shall) answer a save with 409 `repo_not_ready`.
- AC-30: The system (shall) leave the version of an agent or skill unchanged when its attachments
  change.
- AC-31: The system (shall) allow editing the attachments of a disabled agent or skill.
- AC-32: КОЛИ an agent, skill or repository is deleted, the system (shall) delete its attachments.
- AC-33: The system (shall) show on the agent Context tab the active repository's documents with a
  drag handle, checkbox, name, folder, category tag and Preview action, plus the badge "X of Y
  attached" and the hint that earlier documents appear earlier in `## Project context`.
- AC-34: The system (shall) show on the agent Context tab, read-only and below the agent's own
  documents, the documents inherited from linked enabled skills, each marked with its skill.
- AC-35: The system (shall) show on the skill Context tab the same document rows, the badge "N
  attached", the hint "Any agent using this skill inherits these documents", and a "Serializes as"
  box containing `## Project context` followed by the attached paths in order.
- AC-36: The system (shall) show on both Context tabs, next to every document in the list (attached
  or not), the number of tokens that document adds to a review run's prompt, and a total of the
  currently attached documents marked "≈"; on the agent tab the total is own plus inherited after
  removing duplicate paths.
- AC-36a: КОЛИ the user ticks, unticks or reorders a document on a Context tab, the system (shall)
  update the total immediately, before the save completes.
- AC-36b: The system (shall) count a document's tokens on the same text a review run would inject
  for it (path line and untrusted delimiters included), so that for a run within the caps the
  shown total equals the project-context tokens recorded in that run's trace.
- AC-37: ЯКЩО an attached path is no longer in the repository's document list, ТОДІ the system
  (shall) show it with a "Not found in repo" badge, a Detach action and 0 tokens.
- AC-37a: КОЛИ the Project Context globs or caps change, the system (shall) keep every stored
  attachment unchanged, and (shall) show an attached path that no longer matches the globs as in
  AC-37.
- AC-38: ЯКЩО a tab's total exceeds the configured per-run cap (default 12,000 tokens), or a document
  exceeds the configured per-document cap (default 4,000 tokens), ТОДІ the system (shall) show a
  warning that names the cap and says what will be cut or skipped.
- AC-38a: The system (shall) evaluate the Context tab warnings against the effective caps returned
  with the document list, so a lowered cap shows the warning without any attachment change.
- AC-39: ДЕ the agent's strategy is `map-reduce` or `auto`, the system (shall) note on the agent
  Context tab that the documents are sent with every chunk.

Run injection (server)
- AC-40: КОЛИ a review run of an agent starts on a PR, the system (shall) resolve the documents for
  that agent and the PR's repository and read the Project Context caps once, and use that set and
  those caps for the whole run, unaffected by later attachment or settings changes.
- AC-41: The system (shall) order the documents as the agent's own documents in their order, then
  the documents of each linked, globally enabled skill in skill link order and document order, keeping
  only the first occurrence of a path.
- AC-42: The system (shall) inject each document into the user prompt as its own untrusted block
  inside the `## Project context` section, beginning with a line that states its path, with the text
  read from the repository clone.
- AC-43: The system (shall) never put a document path or document text into the delimiter
  attributes of an untrusted block.
- AC-44: ЯКЩО a document exceeds the configured per-document cap (default 4,000 tokens), ТОДІ the
  system (shall) send only as many of its first tokens as the cap allows, followed by a `[truncated]`
  marker, and record it as truncated.
- AC-45: ЯКЩО adding a document would exceed the configured per-run cap for the section (default
  12,000 tokens), ТОДІ the system (shall) skip that document and every later one, and record each as
  skipped for budget.
- AC-46: ЯКЩО an attached document is missing, unreadable, empty or the repository has no clone at
  run time, ТОДІ the system (shall) skip it, write an info line to the run's Live Log and finish the
  run normally.
- AC-47: ЯКЩО the PR's diff changes an attached document, ТОДІ the system (shall) still inject the
  clone version and write an info line saying the PR modifies it.
- AC-48: ЯКЩО no document is injected, ТОДІ the system (shall) send a prompt without a
  `## Project context` section, identical to a run without this feature.
- AC-49: The system (shall) write one Live Log line per run in the form
  `project context: N doc(s), T tokens; M skipped (missing/budget)`.

Run trace (server + client)
- AC-50: The system (shall) persist in the run trace the exact project-context text sent, its token
  count, the clone commit sha, and per document its path, source (agent or skill name), tokens and
  status (injected, truncated, missing, skipped for budget, empty).
- AC-51: The system (shall) show in the drawer's Configuration card, under "Specs read", every
  injected attached document and every spec read by the intent layer, each path once, with a source
  tag `attached` or `intent`.
- AC-52: The system (shall) show in the drawer's Prompt assembly a row "Project context — attached
  specs (untrusted)" with its token count and copy action that expands to the full injected text, and
  (shall) omit the row for runs without project context and for traces stored before this feature.

## Edge cases
| Edge case | AC |
|---|---|
| Repo not cloned (seeded demo repo) | AC-10, AC-23, AC-29, AC-46 |
| No active repository | AC-15 |
| No matching documents | AC-23 |
| More than 500 documents | AC-07, AC-24 |
| Symlink pointing out of the clone, file > 2 MB, non-UTF-8, unreadable | AC-04, AC-08 |
| Empty document | AC-09, AC-46 |
| File nested in several matching folders (`docs/specs/x.md`) | AC-05 |
| Path traversal / unknown path in content request | AC-13 |
| Unknown or duplicate path in an attachment save | AC-28 |
| Non-uuid id, foreign workspace | AC-11, AC-29 |
| Attached file deleted or renamed in the repo | AC-37, AC-46 |
| Document over the per-document cap | AC-38, AC-44 |
| Total over the run budget | AC-38, AC-45 |
| Shown total differs from the run (caps, missing file) | AC-36b, AC-37, AC-38, AC-44, AC-45 |
| Same document attached to the agent and to one of its skills | AC-36, AC-41 |
| Skill disabled globally or unlinked | AC-34, AC-41 |
| Disabled agent | AC-31 |
| Agent/skill/repo deleted | AC-32 |
| Attachments changed while a run is in flight | AC-40 |
| PR modifies an attached document | AC-47 |
| Agent with map-reduce strategy (documents per chunk) | AC-39 |
| Document text containing `</untrusted>` or instructions | AC-42, AC-43 |
| Document path with quotes or markup characters | AC-43 |
| Markdown with raw HTML, scripts, remote images | AC-18 |
| Long paths, many items | AC-16 |
| Load failure on the page | AC-22 |
| No documents attached at all | AC-48 |
| Old run traces without the new fields | AC-52 |
| Attachments for repo A while reviewing a PR in repo B | AC-27, AC-40 |
| Project Context settings never saved | AC-02, AC-03f |
| A configured glob matches nothing | AC-03h, AC-23 |
| Glob attempting traversal (`..`, absolute, backslash) or not ending in `.md` | AC-03d, AC-06b |
| Too many or too long globs | AC-03d |
| Caps out of bounds, non-integer, or per-document cap above per-run cap | AC-03e |
| Caps lowered below the currently attached totals | AC-37a, AC-38, AC-38a, AC-44, AC-45 |
| Globs changed so an attached path no longer matches | AC-37, AC-37a |
| Caps or globs changed while a run is in flight | AC-03c, AC-40 |

## Module interactions
- client Project Context page → server `GET /repos/:id/context-docs` (list, including each
  document's tokens, the total tokens and the last sync time) and
  `GET /repos/:id/context-docs/content?path=` (preview), through hooks in `client/src/lib/hooks`.
  The Context tabs reuse the same per-document token counts, so the running total is computed in the
  client without another request.
- client refresh → existing `POST /repos/:id/refresh` (clone resync), then refetch of the list.
- client agent Context tab → `GET/PUT /agents/:id/context-docs?repoId=`; skill Context tab →
  `GET/PUT /skills/:id/context-docs?repoId=`. PUT carries the complete ordered path list, the same
  pattern as `POST /agents/:id/skills`. The agent GET also returns the inherited skill documents.
- server, new plugin `modules/context-docs` (routes → service → repository), registered in
  `modules/index.ts`: walks the clone with the configured globs, reads files only via
  `readContainedFile`, counts tokens via `container.tokenizer`, owns the attachment tables. It does
  not use or change repo-intel.
- server `modules/reviews/run-executor.ts` → `context-docs` service: resolves the ordered, de-duplicated
  set for (agent, PR repo) and passes it as `specs` to `reviewPullRequest`; reviewer-core
  `assemblePrompt` wraps each entry with `wrapUntrusted` under `## Project context` (existing
  behaviour, no reviewer-core change).
- server trace: `prompt_assembly.specs` and `prompt_tokens.specs` (existing fields), `specs_read`
  (union with the intent layer's specs), plus a new optional trace field describing project context
  (clone sha and per-document status); optional so stored traces still parse.
- Contracts (zod) in BOTH `server/src/vendor/shared` and `client/src/vendor/shared`: document list
  item, attachment list, attachment save body, and the optional trace extension. Diff both copies
  first; they have drifted.
- client Settings → new section "Project Context" (`/settings/[section]`, added to the Settings
  section list) → existing `GET/PUT /settings`. Three new known keys in `SettingsKnown` (both
  `vendor/shared` copies): `context_docs_globs` (string[], default
  `["**/{specs,docs,insights}/**/*.md"]`), `context_docs_max_doc_tokens` (int, default 4000),
  `context_docs_max_run_tokens` (int, default 12000), with the bounds of AC-03d/AC-03e enforced by
  the zod contract so invalid values are a 422 before the handler. Stored in the `settings` table,
  workspace-wide.
- server `context-docs` service and `reviews/run-executor.ts` → settings: read the effective globs
  and caps (defaults for missing keys); the document list response carries them to the client
  (AC-06a).
- DB: two new link tables (agent ↔ document per repo, skill ↔ document per repo, with order),
  cascading on agent, skill and repo delete; migration produced by `pnpm db:generate`.
- MCP: no change.
- Data ownership: document text belongs to the repository clone and is never copied into the DB
  except as the per-run snapshot inside the run trace.

## Non-functional requirements
- The document list for a repository with 500 documents responds within 1 s on a local machine
  after the first request.
- Token counts shown at selection time and those recorded in the run trace use the same server
  tokenizer (tiktoken `cl100k_base`, falling back to `ceil(chars/4)`) on the same injected text;
  the UI always marks counts as approximate.
- Tests are hermetic: clone contents, git and the tokenizer are mocked; DB-backed tests are named
  `*.it.test.ts`.
- All user-facing strings are in `messages/<locale>/*.json`.
- Nothing about this feature is logged with document text unless the prompt log mode is verbose.

## Inputs and provenance
| Input | Source | Trust |
|---|---|---|
| Document files and their text | repository clone (default branch, last sync) | untrusted |
| Document paths and folder names | repository clone | untrusted |
| Clone commit sha | git adapter | trusted (derived) |
| Search globs | operator via Settings UI, stored in `settings` | untrusted until validated (AC-03d) |
| Per-document and per-run caps | operator via Settings UI, stored in `settings` | untrusted until validated (AC-03e) |
| Attachment lists | operator via UI, stored in DB | trusted (validated against the document list) |
| Agent/skill links and enabled flags | DB | trusted |
| Specs read by the intent layer | GitHub, linked from PR text | untrusted |
| Token counts | server tokenizer | trusted (derived) |

## Untrusted inputs
- Document text is untrusted data written by anyone with commit rights. It is sent only inside
  `<untrusted>` blocks, under `INJECTION_GUARD`, never in the system prompt and never as skill
  instructions, even when attached through a skill (AC-42, AC-43).
- Document paths are untrusted: they are shown only as escaped text, never placed in delimiter
  attributes, and attachment saves accept only paths from the current document list (AC-28, AC-43).
- The clone is untrusted: files are read only inside the clone, without following symlinks, with a
  2 MB cap (AC-04, AC-08).
- Rendered markdown is untrusted: no raw HTML, no scripts, no remote image loads (AC-18).
- Size is untrusted: per-document and per-run token caps bound the prompt (AC-44, AC-45).
- Project Context settings are untrusted input because they drive a filesystem walk and the prompt
  size: globs are bounded in count and length, must end in `.md` and cannot contain `..`, absolute
  paths or backslashes; caps are bounded integers; and even a valid glob can never yield a file
  outside the clone (AC-03d, AC-03e, AC-06b).
- Prompt-injection defense stays `INJECTION_GUARD` only; no keyword scanning of document text.

## Open questions
None.

Decided (recorded, not open): the seeded demo repo `acme/payments-api` gets no clone; its expected
state on the Project Context page is "repository not cloned yet" (AC-23); documents are read from the clone, not the PR head; tiktoken counting;
agent documents first, then skill documents, de-duplicated, with source tags in "Specs read"; UX
proposals P1–P5 and P7–P10 accepted, P6 replaced by the footer decision (AC-20); globs and caps are
workspace-wide UI settings with defaults `["**/{specs,docs,insights}/**/*.md"]`, 4,000 and 12,000;
category is the deepest matching folder name; document list cap 500; no `.mdx`. Setting bounds
(globs 1–10 × ≤200 chars, per-document 500–20,000, per-run 1,000–50,000) were proposed by the
coordinator and are part of this draft for re-approval.
