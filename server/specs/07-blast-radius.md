# 07 — Blast radius

**Goal:** show what a PR can break, identically in the web UI and in Claude Code.

**Scope**
- `GET /pulls/:id/blast` maps the repo-intel facade's `BlastResult` to the shared `BlastRadius`
  contract (`modules/blast`). No model call, no migration; the facade is unchanged.
- Consumers: the "Blast radius" block on the PR Overview tab and the MCP tool `get_blast_radius`.
- Out of scope: prior PRs.

**Decisions**
- Changed files come from the stored PR files, else from the clone's diff, else none.
- `changed_symbols` lists every changed symbol; `downstream` only those with callers. A caller in
  the symbol's declaring file is dropped.
- Symbols are ordered by highest caller rank, then caller count, then name; callers by rank,
  file, line. Endpoints and crons are the union over a symbol's caller files.
- Each caller also carries the `endpoints` and `crons` of its own file (`[]` when there are none).
  Both are optional in the contract so that stored payloads still parse.
- `degraded` and `reason` are always sent. `reason` is `flag_off` when repo-intel is disabled.
  Otherwise the index state (`repoIntel.getIndexState`) decides first: `partial` →
  `index_partial`, `failed`/`degraded` → the stored reason or `index_failed`. This is needed
  because the facade answers a partial index with `degraded: false`.
- Each request logs `source: persistent_index | fallback` with the counts.
- UI: a Tree | Graph toggle (Tree by default). Tree is the collapsible list per symbol; Graph is a
  plain SVG with three columns: changed symbol → callers → endpoints and crons. A caller shared by
  several symbols is drawn once and links to its first call site.
- UI: after "Resync" the block refetches every 3 s while the map is degraded.

**Acceptance**
- 200 with the contract for a PR of the caller's workspace; 404 otherwise; 422 for a non-uuid id.
- `curl /pulls/:id/blast` and the MCP `structuredContent` are the same data.

**Known limits**
- The persistent facade path caps callers at 20 in total, not per symbol.
- Endpoints and crons come only from direct caller files.
- The facade's ripgrep fallback (no usable index) applies no caller cap at all.
- The facade returns direct callers only; `BFS_DEPTH` is not applied to blast radius.
