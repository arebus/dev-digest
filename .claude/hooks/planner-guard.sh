#!/bin/sh
# PreToolUse guard for the `spec-creator` subagent only (wired in its frontmatter).
# Write: flat *.plan.md files in the root specs/ and in <package>/specs/ only.
# It only ever restricts: exit 2 = block the tool call, stderr is shown to Claude.

block() {
  echo "implementation-planner guard: $1 Do not work around this; return the plan text instead." >&2
  exit 2
}

input=$(cat)
command -v jq >/dev/null 2>&1 || block "jq is not installed, so the call cannot be checked."
tool=$(printf '%s' "$input" | jq -r '.tool_name // empty' 2>/dev/null) || block "unreadable hook input."
[ -n "$tool" ] || block "unreadable hook input."

case "$tool" in
  Write)
    path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty' 2>/dev/null)
    cwd=$(printf '%s' "$input" | jq -r '.cwd // empty' 2>/dev/null)
    # The cwd's repository first: in a worktree CLAUDE_PROJECT_DIR still points at the original root.
    root=$(git -C "${cwd:-.}" rev-parse --show-toplevel 2>/dev/null) || root=$CLAUDE_PROJECT_DIR
    [ -n "$root" ] || block "cannot find the repository root."

    case "$path" in
      */../* | */./* | */.. | *//*) block "the path must be normalised." ;;
      "$root"/*) rel=${path#"$root"/} ;;
      *) block "writes outside the repository are not allowed." ;;
    esac
    [ -L "$path" ] && block "writing through a symlink is not allowed."

    case "$rel" in
      specs/*/* | client/specs/*/* | server/specs/*/* | reviewer-core/specs/*/* | mcp/specs/*/*) block "specs/ is flat: no subfolders." ;;
      specs/*.plan.md | client/specs/*.plan.md | server/specs/*.plan.md | reviewer-core/specs/*.plan.md | mcp/specs/*.plan.md) ;;
      *) block "only specs/*.plan.md and <package>/specs/*.plan.md (client, server, reviewer-core, mcp) may be written." ;;
    esac
    ;;
  *) ;;
esac
exit 0
