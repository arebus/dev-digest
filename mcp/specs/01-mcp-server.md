# 01 — Local MCP server (M4)

**Goal:** let an MCP client list reviewers, start a review, read its result, repo conventions and a
PR's blast radius.

**Scope:** stdio only; five tools; `get_blast_radius` returns the API's map
([server spec 07](../../server/specs/07-blast-radius.md)). Full plan and verbatim
model-facing texts: [`docs/plans/mcp-server.md`](../../docs/plans/mcp-server.md).

**Decisions**
- Separate package that calls the HTTP API; no server code imported.
- `run_agent_on_pr` is non-blocking; `get_findings` is the poll.
- Arguments are flat: `repo` as `owner/name`, `pr` as a number, `agent` as a name or id.
- `get_findings` by `repo` + `pr` returns the latest run in any status.

**Acceptance**
- `tools/list` returns exactly five tools with annotations and output schemas.
- Every error names the next step.
- stdout carries only JSON-RPC.
