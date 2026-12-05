# Design: Onboarding Tour

Not a spec. This file stores the design input for
[SPEC-2026-12-03-onboarding-tour](2026-12-03-onboarding-tour.md), because the text below was
pasted into the chat and exists nowhere else.

Original screenshots (given as local file paths; they live in a temporary macOS folder, are not
copied into the repo and may no longer exist):
- `/var/folders/vs/g45l103d78xdngchfd9mpkgr0000gn/T/TemporaryItems/NSIRD_screencaptureui_TvXVKd/Screenshot 2026-12-03 at 23.31.55.png`
- `/var/folders/vs/g45l103d78xdngchfd9mpkgr0000gn/T/TemporaryItems/NSIRD_screencaptureui_OzqmGR/Screenshot 2026-12-03 at 23.32.12.png`

## Pasted design notes (verbatim)

What the designs show (page "Onboarding Tour" for repo acme/payments-api, sidebar nav item "Onboarding Tour" under WORKSPACE between Pull Requests and Project Context):
- Header "Onboarding for payments-api", subtitle "Generated from index of 12,450 files · last refreshed 2h ago", buttons "Regenerate" and "Share link".
- Left "ON THIS PAGE" anchor list: Architecture overview, Critical paths, How to run locally, Guided reading path, First tasks.
- Collapsible cards: (1) Architecture overview: prose with inline code refs plus a node diagram (client -> server.ts -> middleware -> redis / api/public/* -> postgres); (2) Critical paths: rows of file path + one-line reason (e.g. "Token validation, used by 14 routes") with an "Open" button; (3) How to run locally: numbered command lines, each with a copy button; (4) Guided reading path: numbered files with a one-line "why read this"; (5) First tasks: visible only in the nav, its card is not shown in the screenshots, so its content/shape is a gap to ask about.

## Transcribed from a pasted image; not the original

Screen 1 (dark theme, full page):
- Top bar: breadcrumb `acme/payments-api > Onboarding Tour`; search field "Search or jump to..." with `⌘K`; refresh icon; bell icon; avatar "Y".
- Sidebar: logo "DevDigest"; repo switcher `acme/payments-a…`, "main · synced 2m ago".
  WORKSPACE: Pull Requests (badge 7), Onboarding Tour (active, highlighted), Project Context.
  SKILLS LAB: Skills, Agents, Conventions, Eval Dashboard. GLOBAL: Memory, Multi-Agent Review,
  Agent Performance, CI Runs.
- Left column "ON THIS PAGE": Architecture overview (active, blue left rule), Critical paths,
  How to run locally, Guided reading path, First tasks.
- Header: "Onboarding for " + `payments-api` (monospace, blue). Subtitle grey: "Generated from
  index of 12,450 files · last refreshed 2h ago". Right: outlined buttons "Regenerate" (circular
  arrow icon) and "Share link" (link icon).
- Card "Architecture overview" (icon tile, collapse chevron up): text "**payments-api** is a Node +
  TypeScript service fronting Stripe. Requests enter through `src/server.ts`, pass middleware
  (auth, rate-limit), and route to `src/api/*`. Persistence is Postgres via a thin `db` client;
  Redis backs sessions and the new rate-limit buckets." Inline code chips blue. Below, a dark inset
  panel with a diagram of monospace boxes: `client` (grey border) → `server.ts` (blue) → arrow to
  `middleware` (orange) → `redis` (green); `middleware` ↓ `api/public/*` (blue) → `postgres`
  (green).
- Card "Critical paths": rows, each with a file icon, monospace path, "— reason", and an "Open"
  button on the right:
  - `src/server.ts` — App bootstrap + middleware chain
  - `src/api/public/index.ts` — Public router — unauthenticated surface
  - `src/middleware/auth.ts` — Token validation, used by 14 routes
  - `src/lib/redis.ts` — Shared Redis singleton — reuse this
- Card "How to run locally" (⌘ icon): numbered dark rows with a copy icon on the right:
  1 `pnpm install`; 2 `cp .env.example .env # add OPENAI + STRIPE keys`;
  3 `docker compose up -d postgres redis`; 4 `pnpm dev # http://localhost:3000`.

Screen 2 (same page scrolled):
- "How to run locally" as above with all 4 rows.
- Card "Guided reading path" (checklist icon): numbered blue circles, monospace path, grey line:
  1 `src/server.ts` — "See the whole request lifecycle in one file";
  2 `src/api/public/index.ts` — "Understand the public contract before touching it";
  3 `src/middleware/auth.ts` — "Auth touches almost everything downstream".
- No "First tasks" card is visible.
