# Workflow retro ledger

Append-only log written by `/workflow-retro` (manual only, see `.claude/skills/workflow-retro/SKILL.md`). One entry per analysed workflow run, newest last. Module learnings from retros live here, not in `<pkg>/INSIGHTS.md`.

Entry format: `.claude/skills/workflow-retro/references/report-template.md`. Findings have stable ids `<module>/<topic>`; a repeat is written as `recurring ×N` with the date of the first entry instead of new text, so trends across runs stay visible.

Numbers come from Claude Code transcripts via `collect.mjs`: tokens are exact when the transcript has `message.usage`, USD is the whole-session figure from `cost-state` when present, otherwise `n/a`.

---

## 2026-12-03 — (no workflow: skill authoring) — workflow-retro skill — session fdb2b74a

**Scope:** whole session; deep: no
**Metrics:** main opus-5-5 44 in / 15.8k out (cache hit 95%, peak ctx 84.8k) + sonnet-5-5 16 in / 21.6k out (cache hit 89%, peak ctx 110.4k) · agents 0 · cache read 1.9M total · wall n/a · fix rounds 0
**Order:** no agents launched
**Vs previous:** first entry in the ledger (baseline only; not comparable with `/sdd-run` or `/pr-self-review` runs)

### Findings
- `scripts/silent-zero-agents` [scripts] — with no `Agent`/`Task` calls in range, `collect.mjs` prints no agents section at all, so "none launched" looks the same as "calls not detected after a format change" — print an explicit line.

### Proposals
- P1 — add `No Agent/Task calls found in range.` to the markdown output of `collect.mjs` when `agents.length === 0` (`.claude/skills/workflow-retro/scripts/collect.mjs`) — evidence: this run's output ends after the token table with no agents line — status: proposed

### Not visible
- USD: no `cost-state` record in the transcript yet; mid-session model switch (opus → sonnet) is visible only as two token rows, not as a cause.

---

## 2026-12-03 — /sdd-run — project-context — session b8d90fcc

**Scope:** from last /sdd-run at 2026-12-03T20:37Z; deep: yes
**Metrics:** main sonnet-5-5 92 in / 16.7k out (peak ctx 128.1k) · agents 8 in 6 launch batches (plan had 2 waves), ~11.0M tokens (cache read 10.2M) · cache hit 94% (main 97%) · agent wall span 20.3m · parallelism 0.9 as printed (about 1.8 over the parallel server+client wave) · fix rounds 1
**Order:** wave 1: implementer ×1 (contract); wave 2: implementer ×2 (server, client); then plan-verifier ×1; architecture-reviewer + security-reviewer in parallel; fix implementer ×1; plan-verifier ×1 (re-check)
**Vs previous:** first entry for this workflow

### Findings
- `agents/dependency-step-blocked` [agents] — server implementer #2 was BLOCKED on S1 (`pnpm add picomatch`): `implementer-guard` refuses installs, so S2–S8 were tested only through a vitest alias until the main session installed it after a user question — dependency steps should not be given to an implementer.
- `agents/arch-reviewer-pass-with-gaps` [agents] — architecture-reviewer #5 had 4 hook denials (pipes, redirects, `git diff` forms), ran 36s / 17 tool uses and returned PASS while "Not checked" listed the `run-executor.ts` diff body and the client components — PASS did not mean those files were reviewed.
- `skills/checks-summary-lost-logs` [skills] — the orchestrator passed a hand-made 2-line `checks.txt` instead of the `checks.sh` output, so plan-verifier reported "no per-test lines" and kept REQ-73 as cannot-verify.
- `skills/state-md-sed-macos` [skills] — `sed -i` without a backup suffix failed on macOS (`invalid command code .`) and left `state.md` stale after wave 1; the chained `echo` was skipped too.
- `scripts/parallelism-factor-misleading` [scripts] — `collect.mjs` printed parallelism 0.9 although server (6.2m) and client (7.3m) ran together, because the wall span includes main-session checks and the user wait.

### Proposals
- P1 — dependency steps are `Track: main`, run by the main session after the user confirms (`.claude/agents/implementation-planner.md`, `.claude/skills/sdd-run/SKILL.md`) — evidence: implementer #2 BLOCKED by the guard hook — status: applied
- P2 — save `checks.sh` stdout verbatim to `r<n>/checks.txt` and pass it as `checks` (`.claude/skills/sdd-run/SKILL.md` Phase 2) — evidence: verifier "checks.txt has no per-test lines" — status: applied
- P3 — architecture-reviewer reads `code.diff` with Read; an unread changed source file gives FINDINGS, not PASS (`.claude/agents/architecture-reviewer.md`) — evidence: 4 hook denials, PASS with a non-empty "Not checked" — status: applied
- P4 — rewrite `state.md` with a heredoc, never `sed -i` (`.claude/skills/sdd-run/SKILL.md` Phase 0) — evidence: `sed: invalid command code .` — status: proposed
- P5 — compute parallelism only over waves with parallel rows (`.claude/skills/workflow-retro/scripts/collect.mjs`) — evidence: printed 0.9 vs about 1.8 for the server+client wave — status: proposed

### Not visible
- USD (no `cost-state` record) and the time spent waiting for the user on the picomatch question. Haiku helper calls are not in transcripts.
- `/pr-self-review` has not run yet, so the escape rate of the sdd-run reviewers is unknown.
