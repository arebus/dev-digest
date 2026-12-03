# specs

Only specs that touch **several modules** (for example client + server + mcp) live here.
A spec for a single module belongs in that module's `specs/` folder (`client/specs`,
`server/specs`, `reviewer-core/specs`, `mcp/specs`).

Specs are written by the `spec-creator` agent ([`.claude/agents/spec-creator.md`](../.claude/agents/spec-creator.md)),
which also holds the template and the EARS rules.

## Conventions
- File: `YYYY-MM-DD-short-name.md`, flat (no subfolders).
- First lines: `Spec ID: SPEC-YYYY-MM-DD-short-name`, `Status: draft | approved | implemented`, `Supersedes:`, `Modules:`.
- A spec is `approved` only after the user's explicit approval. An old spec is never rewritten:
  a new one says what it supersedes and the old one gets `Status: superseded by SPEC-…`.
- Each affected package's `specs/README.md` also links to the cross-module spec.

## Index
