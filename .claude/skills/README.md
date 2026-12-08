# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [onion-architecture](onion-architecture/SKILL.md) | Backend | Onion Architecture for `server/`: ring placement, inward-only imports, ports/adapters, transactions, tests per ring (v1.0.0, sources in its README) |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [frontend-ui-architecture](frontend-ui-architecture/SKILL.md) | Frontend | React/Next.js UI architecture: where code lives, component splitting, constants/helpers/hooks/business logic, import boundaries (v1.0.0, sources in its README) |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [unit-testing](unit-testing/SKILL.md) | Full-stack | Rules for hermetic `*.test.ts(x)` in client/ and server/: fixed clock, cleanup after each test, fakes only at I/O boundaries, LLM via `MockLLMProvider`, no snapshots of dynamic output, a behaviour comment before every assertion |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [engineering-insights](engineering-insights/SKILL.md) | Shared | Reads & maintains per-module INSIGHTS.md (read at start, log only new learnings at end) |
| [sdd-run](sdd-run/SKILL.md) | Shared | Manual-only. Runs the implementation half of SDD from an approved `.plan.md`: parallel `implementer` per package, `plan-verifier`, architecture and conditional security review, a fix loop of at most 2 rounds per reviewer; stops before commit |
| [pr-self-review](pr-self-review/SKILL.md) | Shared | Manual-only pre-PR workflow: matches skills to the diff (all UI skills on `client/`, `onion-architecture` on `server/`), runs parallel `pr-skill-reviewer` subagents, writes a PASS/BLOCK verdict. A hook (`.claude/hooks/pr-gate.sh`) blocks `gh pr create`/`gh pr merge` without a fresh PASS. Does not stop merges made in the GitHub UI or from a plain terminal |
| [workflow-retro](workflow-retro/SKILL.md) | Shared | Manual-only (`disable-model-invocation`, called by no skill or agent). Retrospective of a multi-agent run: tokens per model and agent, launch order and waves, timing (`scripts/collect.mjs` reads Claude Code transcripts; `deep` adds per-agent errors, hook blocks, repeated and shared reads), what was easy, hard, duplicated or missed, concrete edit proposals applied only on confirmation. Appends to `docs/retro/ledger.md` |

## Skill routing

Which skills apply to which paths. The `implementation-planner` and `implementer` agents follow this table ([agents map](../README.md)). So do `test-writer` (the `client/**` and `server/**` rows), `architecture-reviewer` (read-only, over `client/**`, `server/**`, `vendor/shared` and `reviewer-core/**`), `security-reviewer` (read-only, `security` skill over the whole diff) and `doc-writer` (`mermaid-diagram` only).

| Paths | Always (`/pr-self-review` checks these) | When relevant |
|---|---|---|
| `client/**` | `frontend-ui-architecture`, `react-best-practices`, `next-best-practices`, `react-testing-library` (tests) | `zod`, `typescript-expert` |
| `server/**` | `onion-architecture` | `fastify-best-practices` (routes, plugins), `drizzle-orm-patterns` (repository, schema), `postgresql-table-design` (new tables, indexes), `zod` (contracts) |
| `*/src/vendor/shared/**` | `zod`; compare both copies before editing | |
| `reviewer-core/**` | | `typescript-expert` |
| anywhere | `engineering-insights` (READ at start) | `mermaid-diagram` (docs only) |

`/pr-self-review` itself checks only the `client/**` and `server/**` rows. The `implementer` agent does not use `security` (the read-only `security-reviewer` agent does, as a separate review) or `pr-self-review` (manual only).

## What Are Skills?

Skills are modular packages that extend the AI agent with specialized knowledge and workflows. Unlike rules (always applied) or agents (invoked for specific tasks), skills are loaded on-demand when the agent determines they're relevant.

### Skills vs Rules vs Commands vs Agents

| Type | Scope | Loaded | Purpose |
|------|-------|--------|---------|
| **Rules** (`.mdc`) | Project conventions | Always or by file pattern | Persistent guardrails |
| **Commands** (`.md`) | User actions | On `/command` invocation | Slash commands |
| **Skills** (`.md`) | Domain knowledge | On-demand by agent | Specialized knowledge |
| **Agents** (`.md`) | Workflows | Via Task tool | Subagent orchestration |

## Creating New Skills

Each skill has:

- `SKILL.md` — Main skill file with rules and conventions (required)
- `examples.md` — Code examples showing good/bad patterns (recommended)
- `references.md` — Sources and rationale (optional)
