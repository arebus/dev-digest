# .claude

Project setup for Claude Code. This file is a map; the behaviour lives in the linked files.

| Path | Contents |
|---|---|
| [`agents/`](agents/) | Subagent definitions (only agent files go here) |
| [`skills/`](skills/README.md) | Skill catalog and [Skill routing](skills/README.md#skill-routing) |
| `hooks/` | [`pr-gate.sh`](hooks/pr-gate.sh): blocks `gh pr create/merge` without a fresh PASS from `/pr-self-review`. Agent guards, wired in each agent's frontmatter and needing `jq`: [`implementer-guard.sh`](hooks/implementer-guard.sh), [`test-writer-guard.sh`](hooks/test-writer-guard.sh), [`arch-reviewer-guard.sh`](hooks/arch-reviewer-guard.sh), [`doc-writer-guard.sh`](hooks/doc-writer-guard.sh), [`spec-creator-guard.sh`](hooks/spec-creator-guard.sh) |
| `scripts/` | Mechanical work without an LLM. [`checks.sh`](scripts/checks.sh): typecheck, tests, contract-copy sync, import boundaries ([rules](scripts/depcruise-boundaries.cjs)); `--changed` / `--only` / `--fast` / `--check <name>` narrow it, and a passing run is cached by working-tree hash. [`review-diff.sh`](scripts/review-diff.sh): file list and diffs for reviewers, without generated files |
| `docs/retro/ledger.md` (repo root `docs/`) | Append-only log of workflow retrospectives, written only by the manual [`/workflow-retro`](skills/workflow-retro/SKILL.md) skill; no skill or agent starts it |
| [`settings.json`](settings.json) | Project settings (wires `pr-gate.sh`) |

## Agents

Claude delegates based on each agent's `description`; name the agent to make sure it runs. Subagents cannot ask the user anything, so the main session relays their questions and sends the answers back to the same agent.

| Agent | Responsibility | Model | Tools | Invoked by |
|---|---|---|---|---|
| [`researcher`](agents/researcher.md) | Answers one question from the repo or external sources | sonnet | Read, Grep, Glob, Bash, WebSearch, WebFetch | main session |
| [`spec-creator`](agents/spec-creator.md) | Interviews the user, analyses designs, writes SDD specs (EARS) | opus | Read, Grep, Glob, Edit, Write | main session |
| [`implementation-planner`](agents/implementation-planner.md) | Reviews existing requirements and writes an Implementation Plan; never writes specs | opus | Read, Grep, Glob, Write (plan file only) | main session |
| [`implementer`](agents/implementer.md) | Executes an approved plan and tests it; `mode: fix` applies reviewer findings | sonnet | Read, Grep, Glob, Edit, Write, Bash, Skill | `/sdd-run` (one per track, parallel across packages) |
| [`test-writer`](agents/test-writer.md) | Adds tests for existing behaviour, never production code; not part of `/sdd-run` for now | sonnet | Read, Grep, Glob, Edit, Write, Bash, Skill | main session, by hand |
| [`architecture-reviewer`](agents/architecture-reviewer.md) | Checks architecture boundaries, with evidence | sonnet | Read, Grep, Glob, Bash | main session |
| [`plan-verifier`](agents/plan-verifier.md) | Checks code against every item of a plan | sonnet | Read, Grep, Glob | main session |
| [`security-reviewer`](agents/security-reviewer.md) | Traces attacker-controlled input to sinks, with evidence | sonnet | Read, Grep, Glob | main session |
| [`doc-writer`](agents/doc-writer.md) | Documents features, with diagrams | sonnet | Read, Grep, Glob, Edit, Write | main session |
| [`pr-skill-reviewer`](agents/pr-skill-reviewer.md) | Reviews changed files against one skill | inherit | Read, Grep, Glob, Bash | `/pr-self-review` only |

`implementation-planner` and `architecture-reviewer` preload `onion-architecture` and `frontend-ui-architecture`; `security-reviewer` preloads `security`; `doc-writer` preloads `mermaid-diagram`. `implementer` preloads nothing: the plan quotes the rules it needs, and it loads a skill only for a rule the plan lacks. `spec-creator` returns `SPEC QUESTIONS` rounds that the main session relays.

## Inputs and outputs

| Agent | Input | Output | Used by |
|---|---|---|---|
| `researcher` | A question, or `mode: interview` | `NEEDS CLARIFICATION`, `INTERVIEW` or a research report | user, main session |
| `spec-creator` | `feature`, optional `design`, `answers`, `mode` | `SPEC QUESTIONS` rounds, then Spec Report (`DONE`, `BLOCKED`) and an uncommitted spec | user, `implementation-planner` |
| `implementation-planner` | Requirements (spec, issue or request) and, on the second call, the answers and `mode: single\|multi` | `REVIEW` (requirements as read, questions, recommendations, mode) or an Implementation Plan | user, `implementer` |
| `implementer` | The approved plan (file path preferred); optional `track` + `boundaries`, `extra`; with `mode: fix` also the findings to apply | Implementation Report (`DONE`, `PARTIAL`, `BLOCKED`, `FAILED`) and uncommitted changes | main session, `plan-verifier` |
| `test-writer` | Target and the behaviours to cover | `QUESTIONS` or Test Report (`DONE`, `PARTIAL`, `BLOCKED`, `FAILED`) and uncommitted tests | main session |
| `architecture-reviewer` | `scope`, `review-diff.sh` outputs, `checks.sh` summary, optional `previous` (re-review) | Architecture Review (`PASS`, `FINDINGS`, `BLOCKED`) | user, main session |
| `plan-verifier` | Plan, spec path as `requirements`, `review-diff.sh` outputs, `checks.sh` summary, optional `extra`, `previous` | Plan Verification (`COMPLETE`, `INCOMPLETE`, `UNVERIFIED`, `BLOCKED`) | user, main session |
| `security-reviewer` | `scope`, `review-diff.sh` outputs, `checks.sh` summary, optional `previous` (re-review) | Security Review (`PASS`, `FINDINGS`, `BLOCKED`) | user, main session |
| `doc-writer` | `feature`, `state`, `sources` | `QUESTIONS` or Documentation Report (`DONE`, `PARTIAL`, `BLOCKED`) and uncommitted pages | user, main session |
| `pr-skill-reviewer` | `skill`, `files`, `diff` | JSON lines or `NONE` | `/pr-self-review` |

## Permissions and guardrails

No agent has the `Agent` tool, so none can spawn others.

| Agent | Cannot | Enforced by |
|---|---|---|
| `researcher` | Edit or write files, use skills | `tools` allowlist |
| `researcher` | Change anything through Bash | prompt only |
| `implementation-planner` | Run commands, edit anything but `specs/*.plan.md`, use the web | `tools` allowlist + hook |
| `implementer` | Commit, push, `gh`, install dependencies, hand-edit migrations, env files or lockfiles | hook (catches mistakes, not a sandbox) |
| `implementer` | Review architecture or security, write insights | prompt only |
| `test-writer` | Write anything but test files and helpers; run commands outside a fixed list | hook (a test it runs can still write: not a sandbox) |
| `test-writer` | Fix production code or weaken tests, commit | prompt; hook for the writes and commits |
| `architecture-reviewer` | Edit or write files | `tools` allowlist and hook |
| `architecture-reviewer` | Use Bash beyond dependency-cruiser (`--no-config`), read-only git, `ls`, `wc` | hook (not a sandbox) |
| `plan-verifier` | Edit, write, run commands | `tools` allowlist |
| `security-reviewer` | Edit, write, run commands | `tools` allowlist |
| `doc-writer` | Write outside `<package>/docs` and `<package>/README.md` (specs belong to `spec-creator`) | hook |
| `spec-creator` | Write outside `specs/*.md` and `<package>/specs/*.md` (flat) | hook |
| `spec-creator` | Run commands | `tools` allowlist |
| `doc-writer` | Run commands | `tools` allowlist |
| `pr-skill-reviewer` | Edit or write files | `tools` allowlist |
| `pr-skill-reviewer` | Change anything through Bash | prompt only |

## Workflow

Two halves. The first is run by hand, each in its own chat; the second is the `/sdd-run` skill ([`skills/sdd-run`](skills/sdd-run/SKILL.md)), which takes the approved plan file.

```mermaid
flowchart LR
  subgraph hand["By hand (chat 1)"]
    SC[spec-creator<br/>writes spec + .design.md] --> P[implementation-planner<br/>REVIEW, answers, plan with tracks]
    P --> PF[(spec.plan.md)]
  end
  PF -->|"/sdd-run plan=…"| W0[wave 0<br/>contract / core]
  W0 --> W1["wave 1, in parallel<br/>implementer: server · client · mcp"]
  W1 --> C["checks.sh --changed<br/>review-diff.sh"]
  C --> PV[plan-verifier]
  PV --> RV["architecture-reviewer<br/>security-reviewer if risky paths<br/>(in parallel)"]
  RV -->|findings| T{triage}
  T -->|fix| F["implementer mode: fix<br/>per package, parallel"]
  F --> RR["re-review with previous<br/>(max 2 rounds)"]
  RR -->|open| T
  T -->|"decide / limit"| U[ask the user]
  RV -->|PASS| FV[final verify<br/>if fixes changed files]
  RR -->|PASS| FV
  FV --> I[engineering-insights WRITE]
  I --> S["commit by hand,<br/>/pr-self-review, PR"]
```

`/sdd-run` takes `plan=<path>`, optional `spec=`, `from=` (resume from `.claude/sdd-runs/<plan>/state.md`) and free text as extra requirements. A design pasted into the chat is transcribed by `spec-creator` into `<spec name>.design.md`, because a later chat does not have it. Use it for multi-file work; small, well-specified edits are cheaper in the main session. `plan-verifier`, `architecture-reviewer` and `security-reviewer` run in a fresh context; pass them paths, not pasted content.

Parallelism: the plan gives every step a `track` (`contract`, `server`, `client`, `core`, `mcp`) with file boundaries and waves. The contract (both `vendor/shared` copies and endpoint shapes) is wave 0; independent packages then run at the same time, each with `checks.sh --only <pkg> --fast`. `/sdd-run` checks the boundaries after every wave. There is no worktree isolation: tracks never share files.

Order and cost: `plan-verifier` goes first because it is the cheapest check and finds missing work before a review spends tokens on code that will change. Architecture and security review run in parallel and share one fix loop. Reviewers run on Sonnet; `security-reviewer` runs only when the diff touches routes, adapters, platform, `mcp/`, `vendor/shared`, or client code that reads input or renders PR, GitHub or LLM data. Re-reviews get `previous` and check only open findings and the files the fix changed. At most 2 fix rounds per reviewer, then the user decides (more rounds, tech debt, re-plan, fix by hand). `test-writer` stays out of the flow; the verifier's test gaps are listed in the summary.

Checks are scoped so that nobody pays for the whole repository each time:

```sh
sh .claude/scripts/checks.sh --changed --fast   # implementer, once at the end: touched packages, related tests only
sh .claude/scripts/checks.sh --check <name>     # retry one failed check
sh .claude/scripts/checks.sh --changed          # main session: full tests of touched packages + integration
sh .claude/scripts/checks.sh                    # everything; add a base branch to compare with it, e.g. main
sh .claude/scripts/review-diff.sh <out-dir>
```

A fully passing run is cached by the hash of the working tree (in the git dir); an unchanged tree prints `cached:` instead of running again, and a FAIL or a real SKIP is never cached. `--no-cache` forces a run.

`implementation-planner` always asks single-agent or multi-agent before planning. Multi-agent is executed by `/sdd-run`, and the plan only says so; single-agent means the main session executes the plan and checks it with `checks.sh --changed`. Agent roles are the same in both modes.

Plans carry `REQ-nn` / `NON-nn` ids, and reports quote ids instead of repeating the text.

Both follow [Skill routing](skills/README.md#skill-routing), which includes the skills `/pr-self-review` checks.

## Sources for agents

Accessed 2026-11-26. These are living pages; rules are paraphrased.

- S1 [Subagents](https://code.claude.com/docs/en/sub-agents)
- S2 [Permission modes](https://code.claude.com/docs/en/permission-modes)
- S3 [Permissions](https://code.claude.com/docs/en/permissions)
- S4 [Claude Code best practices](https://code.claude.com/docs/en/best-practices)
- S5 [Skills](https://code.claude.com/docs/en/skills)
- S6 [Model configuration](https://code.claude.com/docs/en/model-config)
- S7 [Harness design for long-running apps](https://www.anthropic.com/engineering/harness-design-long-running-apps) (2026-03-24)
- S8 [When and how to use multi-agent systems](https://claude.com/blog/building-multi-agent-systems-when-and-how-to-use-them) (2026-01-23)
- S9 [Hooks reference](https://code.claude.com/docs/en/hooks)
- S10 [Code Review](https://code.claude.com/docs/en/code-review)
- S11 [Reduce hallucinations](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations)
- S12 [Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)
- S13 [Testing Library: queries](https://testing-library.com/docs/queries/about/)
- S14 [Vitest: mocking](https://vitest.dev/guide/mocking)
- S15 [Fastify: testing](https://fastify.dev/docs/latest/Guides/Testing/)
- S16 [Are coding agents generating over-mocked tests?](https://arxiv.org/abs/2602.00409) (preprint, 2026-01)
- S17 [dependency-cruiser rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md)
- S18 [Diátaxis compass](https://diataxis.fr/compass/)
- S19 [Docs as code](https://www.writethedocs.org/guide/docs-as-code/)
- S20 [C4 diagram review checklist](https://c4model.com/diagrams/checklist)
- S21 [Mermaid C4 syntax and its limits](https://mermaid.js.org/syntax/c4.html)
- S22 [Architecture decision record](https://www.martinfowler.com/bliki/ArchitectureDecisionRecord.html)

| Rule | Source | Agent |
|---|---|---|
| P1 A `tools` allowlist is enforced; Bash lets an agent change files | S1 | both |
| P2 A subagent's `permissionMode` is ignored under auto, acceptEdits or bypass, so it is not set | S1, S2 | both |
| P3 Hard limits belong in hooks or deny rules, not prompt text | S3, S4 | implementer |
| P4 `skills:` preloads full skill text; other skills stay reachable through `Skill` | S1, S5 | both |
| P5 Subagents can nest, so `Agent` is left out | S1 | both |
| P6 Subagents cannot ask the user; they return questions and can be resumed | S1 | both |
| P7 `description` drives delegation: say when to use and when not to | S1 | both |
| P8 Plan deliverables and design, not fine implementation detail | S7 | implementation-planner |
| P9 Give a pass/fail check and ask for evidence | S4 | both |
| P10 Role splits cost tokens; the builder writes its tests, review is a fresh context | S8, S4 | both |
| P11 Calm wording; heavy emphasis causes over-application | S4 | both |
| P12 Opus for complex decisions, Sonnet for routine work; reviewers moved to Sonnet to save cost, because they rest on tool output (`checks.sh`, dependency-cruiser) and a verify pass (not from a source; revisit if reviews miss findings) | S6 | both |
| P13 Read-only means no Edit/Write and no `memory` (it enables them); Bash only behind an allowlist hook | S1, S3 | architecture-reviewer, plan-verifier |
| P14 A hook blocks with exit 2, should fail closed, and project frontmatter hooks run only in a trusted folder | S9 | test-writer, architecture-reviewer, doc-writer |
| P15 Run a deterministic tool first; the model explains and covers what it cannot see | S12, S17 | architecture-reviewer |
| P16 Quote with `file:line`, retract what cannot be quoted, allow "cannot verify" | S11 | architecture-reviewer, plan-verifier |
| P17 Review in a fresh context with a separate verification pass; self-grading skews positive | S7, S10 | architecture-reviewer, plan-verifier |
| P18 Test behaviour, mock at boundaries, follow RTL query priority, restore mocks | S13, S14, S16 | test-writer |
| P19 Drive Fastify with `inject()` and `close()` it | S15 | test-writer |
| P20 One row per plan item, only gaps against stated requirements, no general advice | S4 | plan-verifier |
| P21 One Diátaxis type per page, no empty sections | S18 | doc-writer |
| P22 Docs as code: claims rest on code, and code wins over documents | S19, S11 | doc-writer |
| P23 Context and container level, labelled arrows, flowchart instead of Mermaid C4 | S20, S21 | doc-writer |
| P24 A superseded decision is not rewritten; a new one is added | S22 | doc-writer |

In the table, "both" means `implementation-planner` and `implementer`. Not taken from a source: the per-role model choice (our reading of S6), the plan and report formats, the hook allowlists, the "red bug test means `PARTIAL`" rule and the `QUESTIONS`/`BLOCKED` convention.

## Adding an agent

1. List its `tools` explicitly; omitting the field grants everything.
2. Write a `description` that says when to use it and when not to.
3. Define its output format.
4. Add it to the tables above.
5. If it can write or has Bash, give it a guard hook, and check in a trusted folder that the hook really blocks.
6. Do not set `memory` on a reviewer: it enables Read, Write and Edit.
