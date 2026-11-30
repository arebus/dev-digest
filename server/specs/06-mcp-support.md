# 06 — API support for the MCP server

**Goal:** give [`mcp/`](../../mcp/specs/01-mcp-server.md) clean reads and safe run starts.

- `GET /runs/:id` returns `RunDetail`: the run plus its review and findings (review only when `done`).
- `GET /pulls/lookup?repo=owner/name&number=N` finds an imported PR without a GitHub sync or writes
  (404 `repo_not_found` / `pr_not_found`).
- `POST /pulls/:id/review`: an agent already running on the PR is reused (`runs[].reused`);
  a disabled agent requested by id gets 409 `agent_disabled`; the web
  "Run review" dropdown therefore lists only enabled agents.

**Known limit:** the duplicate guard is check-then-insert, not atomic.
