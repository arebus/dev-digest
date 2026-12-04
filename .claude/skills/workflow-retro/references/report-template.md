# Report template

## Ledger entry (append to `docs/retro/ledger.md`, newest last)

```markdown
## YYYY-MM-DD — /<workflow> — <feature or plan name> — session <8 chars>

**Scope:** <boundary line from collect.mjs>; deep: yes|no
**Metrics:** main <in/out tokens, model> · agents <n> in <waves> waves, <tokens> · cache hit <pct> · wall <time> · parallelism <x> · fix rounds <n>
**Order:** wave 1: <type ×n>, wave 2: <type ×n>, …
**Vs previous (<date>):** <tokens ±%, agents ±n, rounds ±n, wall ±%> or "first entry for this workflow"

### Findings
- `<module>/<topic>` [<module>] — <what happened, agent, number or file> — <effect / what to do>. (recurring ×N, first <date>)

### Proposals
- P1 — <edit in one line> (`<file>`) — evidence: <number or quote> — status: proposed | applied | rejected

### Not visible
- <what could not be seen, e.g. "context cleared, agent reports unavailable"> (omit if nothing)
```

Rules: at most 7 findings; ids stable between runs so that repeats can be matched; module tags `[server]`, `[client]`, `[reviewer-core]`, `[e2e]`, `[mcp]`, `[agents]`, `[skills]`, `[scripts]`.

## Chat report

1. **Headline:** workflow, session, scope, one-line cost (tokens, agents, wall time) and the comparison with the previous run.
2. **Metrics:** the token table and the agent-type table from `collect.mjs` (trim the launch-order table to waves unless a row matters).
3. **By agent:** Easy / Hard / Duplicated / Missed, grouped by agent type, outliers named.
4. **Proposals:** numbered `P1…` with evidence and the exact edit; end with the question of which to apply.
5. **Ledger:** path and the ids written, noting which are `recurring`.
