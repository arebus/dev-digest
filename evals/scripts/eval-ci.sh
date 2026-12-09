#!/usr/bin/env bash
# Run evals exactly the way CI does: the settings in ci.env (OpenRouter through the LiteLLM proxy),
# with no local EVAL_* override. The CI workflow calls this same script, so a local run of
#   pnpm eval:ci skills/unit-testing
# is the CI run. With no arguments it runs every tier (skills, agents, workflow).
#
# The OpenRouter key comes from $OPENROUTER_API_KEY, or from ~/.devdigest/secrets.json.

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# 1. Only ci.env decides the run: drop every EVAL_* left over in the shell.
#    The one sanctioned override is CI_EVAL_MODEL (and CI_EVAL_JUDGE_MODEL, default: same model),
#    so each CI job can pick its own model while a local `CI_EVAL_MODEL=... pnpm eval:ci` reproduces it.
ci_model="${CI_EVAL_MODEL:-}"
ci_judge="${CI_EVAL_JUDGE_MODEL:-$ci_model}"
for v in $(env | grep -o '^EVAL_[A-Z_]*' || true); do unset "$v"; done
set -a
# shellcheck source=../ci.env
. ./ci.env
set +a
[[ -n "$ci_model" ]] && export EVAL_MODEL="$ci_model"
[[ -n "$ci_judge" ]] && export EVAL_JUDGE_MODEL="$ci_judge"

if [[ -z "${OPENROUTER_API_KEY:-}" && -f "$HOME/.devdigest/secrets.json" ]]; then
  OPENROUTER_API_KEY="$(node -e 'process.stdout.write((require(process.argv[1]).OPENROUTER_API_KEY)||"")' "$HOME/.devdigest/secrets.json" 2>/dev/null || true)"
fi
: "${OPENROUTER_API_KEY:?OPENROUTER_API_KEY is not set and not in ~/.devdigest/secrets.json}"
export OPENROUTER_API_KEY

# 2. Results come from committed files only. CI checks out a clean tree; locally, warn about
#    uncommitted harness changes, because CI will not see them.
dirty="$(git status --porcelain -- ../.claude ../CLAUDE.md .)"
if [[ -n "$dirty" ]]; then
  if [[ -n "${CI:-}" ]]; then
    echo "error: the checkout has uncommitted changes:" >&2; echo "$dirty" >&2; exit 1
  fi
  echo "warning: these uncommitted changes are included locally, but CI will not see them:" >&2
  echo "$dirty" | sed 's/^/  /' >&2
fi

echo "eval:ci  backend=$EVAL_BACKEND  model=$EVAL_MODEL  judge=$EVAL_JUDGE_MODEL  node=$(node -v)  sha=$(git rev-parse --short HEAD)${dirty:+ (dirty)}" >&2

# 3. Proxy up for the run, always down afterwards (unless it was already running locally).
started=0
if ! curl -fsS "$OPENROUTER_BASE_URL/health/liveliness" >/dev/null 2>&1; then
  scripts/litellm-proxy.sh up
  started=1
fi
trap 'if [[ $started == 1 ]]; then scripts/litellm-proxy.sh down; fi' EXIT

[[ $# -eq 0 ]] && set -- skills agents workflow
pnpm exec vitest run "$@"
