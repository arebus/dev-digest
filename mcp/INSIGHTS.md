# mcp — INSIGHTS

Append-only log of non-obvious things learned. Read before working, write only what is new.
Entry: `YYYY-MM-DD — claim — why / what to do (`path` · `symbol`)`. No line numbers.

## What Works

## What Doesn't Work

## Codebase Patterns

## Tool & Library Notes

- 2026-11-30 — The SDK test client validates `structuredContent` only against output schemas it has listed: call `listTools()` first; link it with `InMemoryTransport.createLinkedPair()` (`test/tools.test.ts`).
- 2026-11-30 — `.mcp.json` must call `mcp/node_modules/.bin/tsx` with `--tsconfig`: the repo root has no `package.json`, so `npx tsx` would not find it (`.mcp.json`).

## Recurring Errors & Fixes

## Session Notes

### 2026-11-30 — MCP server (M4)
- Added SDK test-client and `.mcp.json` launch notes. Spec: `specs/01-mcp-server.md`.

## Open Questions
