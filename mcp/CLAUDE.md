# mcp — @devdigest/mcp

Local stdio MCP server: a thin adapter over the DevDigest HTTP API. npm, run by `tsx`.

## Rules
- No business logic here: rules live in `server/`; this package translates arguments, results and errors.
- stdout is JSON-RPC only; log to stderr, never `console.log`.
- Import `zod/v4`, never bare `zod` (tsconfig maps bare `zod` to v3 for the shared contract types).
- `@devdigest/shared` is `import type` only.
- Model-facing texts live in `src/descriptions.ts` and are user-approved: change them only with the user's agreement.
- Exactly five tools, no server `instructions`, no `alwaysLoad`: session-start token cost matters.
- Read tools must not write: never resolve a PR through `GET /repos/:id/pulls` (it syncs GitHub).
- Tests are hermetic (fake `DevDigestApi`).

## Look here when relevant
- Usage: `README.md` · Brief: `specs/01-mcp-server.md` · Learned gotchas: `INSIGHTS.md`
