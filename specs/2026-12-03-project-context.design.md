# Design: Project Context

Transcribed from a pasted image; not the original. Source: four screenshots described in text in
the chat on 2026-12-03.

## Screen 1: Project Context page
- Entry: sidebar → Workspace → "Project Context". Breadcrumb: `acme/payments-api > Project Context`.
- Layout: three columns.
- Middle column header: "PROJECT CONTEXT", path `.devdigest/specs/`.
- Toolbar icons: + (new file), folder (new folder), upload, refresh.
- File list: public-api.md (selected), security-baseline.md, onboarding-flow.md,
  rate-limiting.prd.md, webhooks.md, data-retention.md.
- Footer: green dot, "Indexed: 12 files · 1,240 chunks · last 5m ago".
- Right pane: filename `public-api.md`; segmented control "Preview | Edit"; top right "Used by 3
  agents" and a circular gauge "78 COVERAGE".
- Right pane body: rendered markdown, e.g. "Public API — PRD", Goals, Requirements with MUST
  statements, Non-goals.

## Screen 2: Agents → Security Reviewer → Context tab
- Agent tabs: Config, Skills, Context, Evals, Stats, CI. Button top right: "Run Review".
- Header: "Project context", badge "2 of 7 attached"; search box "Filter documents…".
- Hint: "Order matters — earlier docs appear earlier in the assembled `## Project context` block.
  Toggle to attach."
- Row: drag handle, checkbox, filename, folder (specs/, docs/, insights/), coloured category tag
  (specs blue, docs green, insights amber), "Preview" button.
- Rows: security-baseline.md (checked), public-api.md (checked), rate-limiting.md, architecture.md,
  deployment.md, incident-2026-04-checkout.md, perf-budget.md.
- Footer left: "≈ 317 tokens". Footer right: "Injected as an untrusted block (## Project context)
  into every run."

## Screen 3: Skills → pr-quality-rubric → Context tab
- Skill tabs: Config, Context, Preview, Evals, Stats, Versions. Badges: `rubric`, `v5`. Button:
  "Run on evals".
- Header: "Project context to use", badge "1 attached"; filter box.
- Hint: "Any agent using this skill inherits these documents."
- Rows as on screen 2 (drag handle, checkbox, name, folder, tag, eye icon for preview);
  public-api.md checked.
- Box "SERIALIZES AS": `## Project specifications` / `- specs/public-api.md`.
- No token counter visible on this screen.

## Screen 4: PR #482 → Agent runs → run drawer
- Title: "Agent run · Security Reviewer · PR #482"; trace/log tabs.
- Configuration card: Model gpt-4.1; Skills loaded: secret-leakage-gate, lethal-trifecta,
  pr-quality-rubric; Memory pulled: 2 items; Specs read: specs/security-baseline.md
  specs/public-api.md.
- Stats: duration 8.2s, tokens 15k→1.2k, cost $0.06, findings 3.
- Prompt assembly list, each row with copy and expand actions, in this order: System; Skills —
  enabled skill bodies; Project context — attached specs (untrusted); Repo skeleton — repo-intel
  (dynamic); Callers of changed symbols — repo-intel (dynamic); User / diff (dynamic).
