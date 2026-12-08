#!/usr/bin/env bash
# Runs each generated test file against its fixture inside a throw-away folder
# in server/ or client/, then removes the folder. Usage: run-tests.sh <iteration-dir>
set -u
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
FIX="$ROOT/.claude/skills/unit-testing/evals/fixtures"
IT="$1"

run_case() { # <eval-dir> <fixture-dir> <pkg> <tmp-parent> <test-file>
  local eval_dir="$1" fixture="$2" pkg="$3" parent="$4" test="$5"
  for cfg in with_skill without_skill; do
    local out="$IT/$eval_dir/$cfg/outputs"
    [ -f "$out/$test" ] || { echo "$eval_dir/$cfg: no $test"; continue; }
    local tmp="$ROOT/$pkg/$parent/__eval_tmp_$cfg"
    rm -rf "$tmp" && mkdir -p "$tmp"
    cp "$FIX/$fixture"/*.ts "$tmp/" && cp "$out/$test" "$tmp/"
    (cd "$ROOT/$pkg" && ./node_modules/.bin/vitest run "$parent/__eval_tmp_$cfg" --reporter=verbose) > "$out/vitest.log" 2>&1
    echo "$eval_dir/$cfg: exit $? — $(grep -E 'Tests +[0-9]' "$out/vitest.log" | tr -s ' ')"
    rm -rf "$tmp"
  done
}

run_case eval-1-run-summary-time-and-ids run-summary     server src/modules run-summary.test.ts
run_case eval-2-finding-triage-llm       finding-triage  server src/modules classify.test.ts
run_case eval-3-pr-labels-fetch-retry    pr-labels-fetch client src/lib     pr-labels.test.ts
