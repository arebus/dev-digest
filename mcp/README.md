# @devdigest/mcp

Local MCP server (stdio) for DevDigest. It calls the API at `DEVDIGEST_API_URL`
(default `http://127.0.0.1:3001`), so the API must be running (`./scripts/dev.sh`).

| Tool | What it does | Writes |
|---|---|---|
| `list_agents` | Configured reviewer agents | no |
| `run_agent_on_pr` | Starts a review, returns `run_id` at once (paid LLM call) | yes |
| `get_findings` | Verdict and findings by `run_id`, or the latest run of `repo` + `pr` | no |
| `get_conventions` | Repo conventions | no |
| `get_blast_radius` | A PR's changed symbols, their callers, affected endpoints and crons (`GET /pulls/:id/blast`) | no |

## Commands

```sh
npm install
npm test
npm run typecheck
npx @modelcontextprotocol/inspector ./node_modules/.bin/tsx src/index.ts
```

Claude Code picks the server up from the root `.mcp.json`; check it with `/mcp`.
