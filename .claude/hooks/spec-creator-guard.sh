#!/bin/sh
# PreToolUse guard for the `spec-creator` subagent only (wired in its frontmatter).
# Edit/Write: flat *.md files in the root specs/ and in <package>/specs/ only.
# It only ever restricts: exit 2 = block the tool call, stderr is shown to Claude.

block() {
  echo "spec-creator guard: $1 Do not work around this; put it under 'Suggested edits outside scope'." >&2
  exit 2
}

input=$(cat)
command -v jq >/dev/null 2>&1 || block "jq is not installed, so the call cannot be checked."
tool=$(printf '%s' "$input" | jq -r '.tool_name // empty' 2>/dev/null) || block "unreadable hook input."
[ -n "$tool" ] || block "unreadable hook input."

case "$tool" in
  Edit | Write)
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
      *.plan.md) block "plans belong to implementation-planner." ;;
      specs/*.md | client/specs/*.md | server/specs/*.md | reviewer-core/specs/*.md | mcp/specs/*.md) ;;
      *) block "only specs/*.md and <package>/specs/*.md (client, server, reviewer-core, mcp) may be written." ;;
    esac
    ;;
  *) ;;
esac
exit 0
