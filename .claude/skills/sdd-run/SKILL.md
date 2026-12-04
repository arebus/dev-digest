---
name: sdd-run
description: Runs the implementation half of Spec Driven Development from an approved Implementation Plan (the spec and the plan are made earlier, by hand, with spec-creator and implementation-planner). Implements per package in parallel where the plan allows, checks, verifies against the plan, runs architecture and (for risky paths) security review, and iterates fixes until the reviewers pass or the round limit is reached. Stops before any commit. Run manually with /sdd-run.
argument-hint: plan=<path to .plan.md> [spec=<path>] [from=<phase>] [extra requirements as text]
disable-model-invocation: true
---
# SDD run (orchestrator)

You are the orchestrator: the main session. Subagents cannot spawn agents, so you launch them, pass **paths, never pasted content**, and decide at each gate. You never write the feature yourself, never commit, push or run `gh`, and never run `/pr-self-review` (manual only).

Spec and plan were made earlier, by hand. This command does not write specs or plans. Without `plan=` stop and say: run `implementation-planner` first.

## Input
- `plan=` (required): path to `<spec name>.plan.md`.
- `spec=`: default is the spec next to the plan (same name without `.plan`). `<spec name>.design.md` next to it is picked up if it exists.
- `from=`: `implement | checks | verify | review | final | wrap-up`: continue from `state.md` (below) and redo only that phase and the later ones. For `implement` redo only tracks whose status is not `DONE`.
- Any other text is extra requirements.

## Phase 0: Intake
1. Run `engineering-insights` READ for the packages in the plan; state 1–3 relevant points.
2. Read the plan. It must say `Execution mode: multi` and have REQ ids. A `single` plan is not run by this command: say that the main session executes it, and stop.
3. Branch: not `main`. Branch names follow the lesson (`feat/lNN-<feature>`); on `main`, ask the user for a branch name and create it, never commit.
4. Run dir `.claude/sdd-runs/<plan name>/` (gitignored). Create `state.md` (table `phase | track | status | round | report paths`) and, if the user gave extra text, `extra.md` with one statement per line, verbatim. Update `state.md` after every phase and every agent result; it is what `from=` resumes from.
5. Define the passes once: `ctx` = the plan path plus `extra.md` and `<spec>.design.md` when they exist.

## Phase 1: Implement (parallel by track)
Read `## Parallel tracks` of the plan: tracks, waves, boundaries.
- Steps marked `Track: main` (dependency installs: `implementer-guard` blocks `pnpm add`) are run by you before wave 0, only after the user confirms.
- Wave 0 (`contract`, and `core` when named): one `implementer` per track.
- Wave 1: one `implementer` per remaining track, **all Agent calls in one message** so they run at the same time. Pass: `plan`, `track`, `boundaries`, `extra` (the design and `extra.md`), nothing else.
- Later waves only after the earlier wave is `DONE`.
- No `Parallel tracks`, or a single track: one `implementer`, sequential.
- After each wave check boundaries: `git diff --name-only` plus untracked files against the union of boundaries; a file outside every track's globs, or inside another track's, stops the run and goes to the user.
- `BLOCKED` or `FAILED` in one track does not stop the tracks already running. After the wave stop and ask the user (answer the questions, fix the plan by hand, or retry the track).

## Phase 2: Checks
`sh .claude/scripts/checks.sh --changed` (full tests of touched packages, integration included; cached when the tree is unchanged). Then `sh .claude/scripts/review-diff.sh .claude/sdd-runs/<plan name>/r<n>/` (`n` = fix round, 0 first). Save the `checks.sh` stdout verbatim (with its `logs:` line) to `r<n>/checks.txt` and pass that file as `checks`; never a hand-made summary. A failing check goes to `implementer mode: fix` for the track that owns the file, as a finding, and counts as a fix round.

## Phase 3: Plan verify
`plan-verifier` (sonnet): `plan`, `requirements` = the spec path, `files`, `diff` = `changes.diff`, `checks`, `extra` = `extra.md` and the design. `INCOMPLETE` → Review-Fix Loop with the Gaps. `UNVERIFIED` is reported in the summary, not looped. Keep its test gaps for the summary: `test-writer` is not part of this command.

## Phase 4: Architecture and security review, in parallel
- Always `architecture-reviewer` (`scope: diff`, `files`, `diff` = `code.diff`, `checks`).
- `security-reviewer` only if the diff touches one of: `server/src/modules/*/routes.ts`, `server/src/adapters/**`, `server/src/platform/**`, `mcp/**`, `*/src/vendor/shared/**`, or `client/**` that reads input or renders PR, GitHub or LLM data. Otherwise write "skipped: <paths>" in `state.md` and the summary.
- Start both in one message. Merge their findings into one list for one loop.

## Phase 6: Final verify
Only if a fix round changed files. `checks.sh --changed`, then `plan-verifier` with `previous` = the last verification report, so that only open items and items whose files changed are checked.
## Phase 7: Wrap-up
Run `engineering-insights` WRITE (only new, substantive learnings, from the agents' "Insight candidates" and what happened). Print the summary:
- tracks and statuses, fix rounds used per reviewer;
- findings by label: fixed, `defer` (pre-existing or INFO), accepted as debt;
- test gaps named by the verifier, as a list for manual work;
- skipped reviews and why.
End with: commit everything, then run `/pr-self-review`, then open the PR. Do not commit.

## Review-Fix Loop
Applies to plan-verifier Gaps, architecture findings and security findings. Details and wording: `references/review-fix-loop.md`.

1. Triage every item: `fix` (new, CRITICAL or WARNING; HIGH for security), `defer` (pre-existing or lower severity: log only), `decide` (needs a design decision: contract, dependency, conflict with the plan). `decide` stops the loop at once and asks the user.
2. Fix: group `fix` items by the package of their file. `implementer mode: fix` per group, **in parallel** across packages; findings in `vendor/shared` go first to one `implementer`. Pass `plan`, `findings` with ids, `extra`, `track`.
3. `checks.sh --changed --fast`, then a new `review-diff.sh` into `r<n>/`.
4. Re-review the same reviewers that still had open `fix` items, in parallel, with `previous` = their last report.
5. Stop early and escalate if a round resolved nothing or a `regression` appeared.
6. Limit: 2 fix rounds per reviewer. Then ask the user: one more round, accept as tech debt, re-plan by hand with the planner, or fix by hand.

## Rules
- Pass paths to agents; they see none of this conversation.
- Never weaken a test, skip a check or relabel a finding to end a loop.
- A hook may block an agent action; report it, do not work around it.
- Reply in the language of the user.
