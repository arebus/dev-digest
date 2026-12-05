# Review-Fix Loop: details

Used by `/sdd-run` after `plan-verifier`, `architecture-reviewer` and `security-reviewer`.

## Triage table

| Source | `fix` | `defer` | `decide` |
|---|---|---|---|
| plan-verifier | `partial`, `missing`, `violated` | `cannot-verify` (listed in the summary) | the plan itself is wrong or contradicts the code |
| architecture-reviewer | `new` and CRITICAL or WARNING | `pre-existing`, SUGGESTION | the fix changes a contract, a port, a module facade or adds a dependency |
| security-reviewer | `new` and CRITICAL or HIGH | `pre-existing`, MEDIUM ("Manual verification") | the fix changes an API shape or needs a new dependency |

The orchestrator may not turn a `fix` into `defer` to end the loop; the only way out is the user's answer.

## Round

```
review r0 → triage → [ fix → checks --fast → review-diff r<n> → re-review with previous ] x2 → PASS | escalate
```

- Reviewers pass again only if they still had open `fix` items. One that passed is not run again, unless a later fix touched files it reported on.
- Re-review output: `Previous findings` table (`resolved | still-open`) plus any `regression`.
- A round counts as spent even if `checks.sh` fails after the fix.

## Early stop

Escalate before the limit when:
- no earlier finding became `resolved` in a round;
- a `regression` appeared in a rule or file that was clean before;
- the same finding id is `still-open` after a fix that claimed it.

## Escalation message

Ask once, with the open items (id, file:line, one line each):

1. One more round (only if rounds are not exhausted by early stop).
2. Accept as tech debt: record the ids in `state.md` and the final summary.
3. Re-plan: the user runs `implementation-planner` again with these findings; `/sdd-run from=implement` continues.
4. Fix by hand; then `/sdd-run from=review`.

## Parallel fix groups

Group by the first path segment of the file: `server/`, `client/`, `reviewer-core/`, `mcp/`. A finding in `*/src/vendor/shared/*` is fixed first by one `implementer` (both copies), because the other groups depend on the contract. Two groups never share a file; if two findings need the same file, put them in one group.
