# repo — INSIGHTS

Append-only log of non-obvious things learned. Read before working, write only what is new.
Entry: `YYYY-MM-DD — claim — why / what to do (`path` · `symbol`)`. No line numbers.

## What Works
<!-- Approaches that succeeded after alternatives were weighed or tried. -->

- 2026-12-08 — Evaluating `onion-architecture`: blatant layering violations (Drizzle in a route, SDK in a service) are found just as well without the skill because `server/CLAUDE.md` and existing modules teach them; only fixtures that copy a *known* violation (e.g. a service taking the whole `Container`) discriminate. The skill also catches incidental issues (type-only `helpers → ./repository` import, a module writing another module's table), so "file X is clean" assertions fail unless the fixture is checked against every rule first (`.claude/skills/onion-architecture/evals/evals.json`, `onion-architecture-workspace/`).

## What Doesn't Work
<!-- Dead ends and antipatterns, with the reason. Most valuable section. -->

## Codebase Patterns
<!-- Conventions and architecture decisions not obvious from a single file. -->

## Tool & Library Notes
<!-- Dependency / CLI quirks, versions. -->

- 2026-11-26 — Commit everything BEFORE running `/pr-self-review` — `diff-hash.sh` hashes committed, staged and unstaged diffs separately, so committing the same code afterwards makes `last.json` stale and the PR gate blocks (`.claude/skills/pr-self-review/scripts/diff-hash.sh`).
- 2026-11-26 — `/pr-self-review` diffs against LOCAL `main`; run `git fetch origin main:main` first, or already-merged work is reviewed again (22 agents instead of a few) (`.claude/skills/pr-self-review/SKILL.md`).
- 2026-11-26 — dependency-cruiser resolves npm deps to `node_modules/.pnpm/<pkg>@…/node_modules/<pkg>/…`, so the `^node_modules/drizzle-orm`-style rules proposed in `enforcement.md` would never match — match on the package name, and verify with a known violation before trusting a clean run (`.claude/skills/onion-architecture/references/enforcement.md`).
- 2026-11-26 — Running `server/node_modules/.bin/depcruise ../client/src --ts-config ../client/tsconfig.json` from `server/` resolves client aliases to `server/src/vendor/shared` (a false cross-package edge) — omit `--ts-config` for other packages (`.claude/agents/architecture-reviewer.md`).
- 2026-11-26 — Agent files added to `.claude/agents/` are not callable right away (`Agent type '…' not found`); they appeared later in the same session — don't smoke-test a new agent in the turn that creates it.
- 2026-11-27 — `checks.sh main` on a branch stacked on unmerged commits reports their boundary violations as new (e.g. `conventions/helpers.ts` → `repository.ts`) — run it with the default base `HEAD` to judge only the working-tree change (`.claude/scripts/checks.sh`).

- 2026-12-03 — The `implementer-guard` hook rejects `pnpm add` ("installing or changing dependencies is not allowed"), so a plan's dependency step blocks the server track — install the dependency from the main session before wave 1, and note `pnpm add` exits non-zero with `ERR_PNPM_IGNORED_BUILDS` even when the package was added (`.claude/hooks/implementer-guard.sh`).

- 2026-12-04 — `/sdd-run` on an already-dirty tree: snapshot `git diff --name-only` plus untracked files into the run dir before wave 0 and diff against it for boundary checks; `review-diff.sh` still lists the old dirty files (174 files for a 122-file feature), so tell reviewers which baseline files to ignore (`.claude/sdd-runs/<plan>/baseline-files.txt`).
- 2026-12-04 — A track can legitimately break a test outside every track glob (`server/test/contracts.test.ts` imported the removed `Onboarding` schema): put contract-consumer tests in the contract track's boundaries when the plan replaces a schema (`.claude/skills/sdd-run/SKILL.md`).

- 2026-12-08 — skill-creator scripts (`eval-viewer/generate_review.py`, `scripts/aggregate_benchmark`) need Python ≥3.10 but the system `python3` is 3.9.6 (`TypeError: unsupported operand type(s) for |`) — run them with `uv run --python 3.12 --no-project python …`; the aggregator only finds runs laid out as `iteration-N/eval-*/<config>/run-*/grading.json`.

## Recurring Errors & Fixes
<!-- `exact error text` — cause — fix. -->

- 2026-12-03 — `syntax error near unexpected token ';;'` in a `#!/bin/sh` script — cause: a one-line `case … in pat) … ;; esac` inside `$( … )` is rejected by macOS `sh` (bash in POSIX mode) — fix: use `if [ "${f#prefix}" != "$f" ]` there (`.claude/scripts/checks.sh`, cache-key block).

## Session Notes
<!-- ### YYYY-MM-DD — task, then 1–3 bullets of what was added. -->

### 2026-11-26 — PR self-review and ConfigTab fix
- Added the commit-before-review and stale local `main` traps.

### 2026-11-26 — test-writer, architecture-reviewer, plan-verifier, doc-writer agents
- Added two dependency-cruiser traps and the delay before new agents become callable.

### 2026-12-03 — First live `/sdd-run` (Project Context)
- Parallel contract/server/client tracks stayed inside their boundaries; added the dependency-install hook trap.

### 2026-12-03 — SDD workflow audit: scoped checks.sh, implementer fix mode, security-reviewer
- Added the `case`-in-`$()` shell error. Not logged: the checks.sh flags and cache, they are documented in `.claude/README.md`.

### 2026-12-08 — onion-architecture skill evals (skill-creator)
- Added the Python ≥3.10 / uv trick for skill-creator scripts and which eval fixtures actually discriminate the skill (3 iterations, 9 cases).

## Open Questions
<!-- - [ ] YYYY-MM-DD — question — look at: … -->
- [ ] 2026-11-26 — Do the new agents behave and do their frontmatter hooks block live? Smoke tests not run yet (also `security-reviewer`, and `implementer` with `mode: fix`, added 2026-12-03; and the `/sdd-run` skill with parallel `track`s, `previous` re-review and Sonnet reviewers, added 2026-12-03 — first live run should confirm that parallel implementers stay inside their `boundaries`) — look at: `.claude/agents/`, `.claude/hooks/*-guard.sh`.
