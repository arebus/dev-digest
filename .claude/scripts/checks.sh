#!/bin/sh
# Every mechanical check, no LLM. Prints one line per check; details go to log files.
# Usage: checks.sh [options] [base]      base for the change-set checks (default HEAD)
#   --no-it          skip the server integration suite (Docker)
#   --only <list>    run only these packages: server,client,core,e2e,mcp (comma separated)
#   --changed        run only the packages the change set touches (reviewer-core also
#                    typechecks the server, which consumes its source)
#   --fast           typecheck + `vitest related` on the changed files, no integration
#   --check <name>   run exactly one check by its name (server-unit, client-typecheck,
#                    boundaries, contracts-sync, ...), for retrying a failure
#   --no-cache       ignore the result cache
# contracts-sync and boundaries always run, except with --check.
# A fully passing run is cached by the state of the working tree (git dir/devdigest-checks);
# a FAIL is never cached, and a run with a real SKIP (missing Docker, dependencies) is not either.
# Exit 1 if any check FAILs. SKIP is not a pass: report it.
# Server tests run with an empty HOME and empty keys, so they never call real services.

it=1 fast=0 filter=0 sel="" only_check="" use_cache=1 changed_flag=0 only_flag=""
usage() { echo "usage: checks.sh [--no-it] [--only list] [--changed] [--fast] [--check name] [--no-cache] [base]" >&2; exit 2; }
while [ $# -gt 0 ]; do
  case "$1" in
    --no-it) it=0 ;;
    --fast) fast=1 it=0 ;;
    --changed) changed_flag=1 ;;
    --no-cache) use_cache=0 ;;
    --only) [ $# -ge 2 ] || usage; only_flag=$2; shift ;;
    --check) [ $# -ge 2 ] || usage; only_check=$2; shift ;;
    -*) usage ;;
    *) break ;;
  esac
  shift
done

root=$(git rev-parse --show-toplevel) || exit 1
cd "$root" || exit 1
base=${1:-HEAD}
[ "$base" = HEAD ] || base=$(git merge-base "$base" HEAD) || exit 1
out=$(mktemp -d "${TMPDIR:-/tmp}/dd-checks.XXXXXX")
mkdir "$out/home"
failed=0 ran=0 realskip=0 extra_checks=""
export NO_COLOR=1 FORCE_COLOR=0

if ! command -v node >/dev/null 2>&1; then
  for d in "$HOME"/.nvm/versions/node/*/bin; do [ -x "$d/node" ] && PATH="$d:$PATH"; done
  export PATH
fi

changed=$({
  git -c core.quotePath=false diff --name-only --no-renames "$base"
  git -c core.quotePath=false ls-files --others --exclude-standard
} | sort -u)

# ---- which packages ----------------------------------------------------------
if [ -n "$only_flag" ]; then
  filter=1
  for p in $(printf '%s' "$only_flag" | tr ',' ' '); do
    case "$p" in server | client | core | e2e | mcp) sel="$sel $p" ;; *) usage ;; esac
  done
elif [ "$changed_flag" = 1 ]; then
  filter=1
  for p in server client reviewer-core e2e mcp; do
    printf '%s\n' "$changed" | grep -q "^$p/" || continue
    case "$p" in
      reviewer-core) sel="$sel core"; extra_checks="$extra_checks server-typecheck" ;;
      *) sel="$sel $p" ;;
    esac
  done
fi
sel="$sel "
extra_checks="$extra_checks "

pkgkey() { case "$1" in reviewer-core) echo core ;; *) echo "$1" ;; esac; }

active() { # check-name dir
  if [ -n "$only_check" ]; then [ "$1" = "$only_check" ]; return; fi
  [ "$filter" = 0 ] && return 0
  case "$sel" in *" $(pkgkey "$2") "*) return 0 ;; esac
  case "$extra_checks" in *" $1 "*) return 0 ;; esac
  return 1
}

# ---- cache -------------------------------------------------------------------
sha() { if command -v shasum >/dev/null 2>&1; then shasum -a 256; else sha256sum; fi | cut -d' ' -f1; }

cachefile=""
if [ "$use_cache" = 1 ] && [ -z "$only_check" ]; then
  cachedir="$(cd "$(git rev-parse --git-dir)" && pwd)/devdigest-checks"
  key=$({
    printf 'it=%s fast=%s filter=%s sel=%s extra=%s base=%s\n' "$it" "$fast" "$filter" "$sel" "$extra_checks" "$base"
    git rev-parse HEAD
    git diff "$base"
    git -c core.quotePath=false ls-files --others --exclude-standard | sort |
      while IFS= read -r f; do
        if [ "${f#.claude/pr-self-review/}" != "$f" ]; then continue; fi
        printf '%s %s\n' "$f" "$(git hash-object -- "$f")"
      done
  } | sha)
  cachefile="$cachedir/$key.txt"
  if [ -f "$cachefile" ]; then
    cat "$cachefile"
    echo "cached: $(printf '%s' "$key" | cut -c1-12) (same working tree as a passing run; --no-cache to rerun)"
    exit 0
  fi
fi

report() { # name status detail
  printf '%-20s %-5s %s\n' "$1" "$2" "$3"
  printf '%-20s %-5s %s\n' "$1" "$2" "$3" >>"$out/summary.txt"
  ran=$((ran + 1))
  [ "$2" = FAIL ] && failed=1
  if [ "$2" = SKIP ]; then
    case "$3" in "no changed files" | "--no-it" | "--fast"*) ;; *) realskip=1 ;; esac
  fi
}

run() { # name dir command...
  name=$1 dir=$2
  shift 2
  if [ ! -x "$root/$dir/node_modules/.bin/tsc" ]; then
    report "$name" SKIP "dependencies not installed in $dir/"
    return
  fi
  log="$out/$name.log"
  if (cd "$root/$dir" && "$@") >"$log" 2>&1; then
    report "$name" PASS "$(grep -E '^ +Tests ' "$log" | sed -E 's/^ +Tests +//' | tail -1)"
  else
    report "$name" FAIL "log: $log"
    grep -E 'FAIL |error TS|Error:|^ +Tests ' "$log" | head -15 | sed 's/^/    /'
  fi
}

isolated() {
  env HOME="$out/home" OPENAI_API_KEY= ANTHROPIC_API_KEY= OPENROUTER_API_KEY= GITHUB_TOKEN= "$@"
}
plain() { "$@"; }

related_files() { # dir -> changed source files under dir that exist, relative to dir
  printf '%s\n' "$changed" | sed -n "s#^$1/##p" | grep -E '\.(ts|tsx|js|jsx|mjs|cjs)$' |
    while IFS= read -r f; do [ -f "$root/$1/$f" ] && printf '%s\n' "$f"; done
}

typecheck() { # name dir command...
  active "$1" "$2" || return
  run "$@"
}

tests() { # name dir wrapper extra-vitest-args   (--fast runs only tests related to the change)
  name=$1 dir=$2 wrap=$3 extra=$4
  active "$name" "$dir" || return
  if [ "$fast" = 1 ]; then
    files=$(related_files "$dir")
    if [ -z "$files" ]; then
      report "$name" SKIP "no changed files"
      return
    fi
    set -f
    # shellcheck disable=SC2086
    run "$name" "$dir" $wrap ./node_modules/.bin/vitest related $files --run $extra
    set +f
  else
    set -f
    # shellcheck disable=SC2086
    run "$name" "$dir" $wrap ./node_modules/.bin/vitest run $extra
    set +f
  fi
}

# Rancher Desktop: testcontainers needs its socket (server/INSIGHTS.md).
if [ -z "${DOCKER_HOST:-}" ] && [ -S "$HOME/.rd/docker.sock" ]; then
  export DOCKER_HOST="unix://$HOME/.rd/docker.sock" TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock
fi
export DOCKER_CONFIG="${DOCKER_CONFIG:-$HOME/.docker}"

typecheck server-typecheck server ./node_modules/.bin/tsc --noEmit -p tsconfig.json
tests server-unit server isolated "--exclude **/*.it.test.ts"
typecheck client-typecheck client ./node_modules/.bin/tsc --noEmit
tests client-test client plain ""
typecheck core-typecheck reviewer-core ./node_modules/.bin/tsc --noEmit -p tsconfig.json
tests core-test reviewer-core plain "--passWithNoTests"
typecheck e2e-typecheck e2e ./node_modules/.bin/tsc --noEmit -p tsconfig.json
typecheck mcp-typecheck mcp ./node_modules/.bin/tsc --noEmit -p tsconfig.json
tests mcp-test mcp plain ""

# ---- change-set checks -------------------------------------------------------
# The two vendor/shared contract copies have old drift, so compare what CHANGED.
hunks() {
  if git ls-files --error-unmatch "$1" >/dev/null 2>&1; then
    git diff -U0 "$base" -- "$1" | grep -E '^[+-]' | grep -vE '^(\+\+\+|---) '
  elif [ -f "$1" ]; then
    sed 's/^/+/' "$1"
  fi
}
if [ -z "$only_check" ] || [ "$only_check" = contracts-sync ]; then
  drift=""
  for name in $(printf '%s\n' "$changed" |
    sed -nE 's#^(server|client)/src/vendor/shared/contracts/(.*)$#\2#p' | sort -u); do
    a=$(hunks "server/src/vendor/shared/contracts/$name")
    b=$(hunks "client/src/vendor/shared/contracts/$name")
    [ "$a" = "$b" ] || drift="$drift $name"
  done
  if [ -n "$drift" ]; then
    report contracts-sync FAIL "changed differently in server and client:$drift"
  else
    report contracts-sync PASS "changed contract files match in both copies"
  fi
fi

# Import boundaries: violations in changed files fail, older ones are only counted.
if [ -z "$only_check" ] || [ "$only_check" = boundaries ]; then
  if [ -x server/node_modules/.bin/depcruise ]; then
    log="$out/boundaries.log"
    (cd server && ./node_modules/.bin/depcruise src ../reviewer-core/src \
      --config ../.claude/scripts/depcruise-boundaries.cjs --output-type err) >"$log" 2>&1
    violations=$(grep -E '^ +error ' "$log")
    if [ -z "$violations" ] && ! grep -q 'no dependency violations' "$log"; then
      report boundaries FAIL "depcruise did not run, log: $log"
    else
      new="" old=0
      while IFS= read -r line; do
        [ -n "$line" ] || continue
        from=$(printf '%s' "$line" | sed -E 's/^ +error [^:]+: ([^ ]+) .*/\1/')
        case "$from" in ../*) path=${from#../} ;; *) path="server/$from" ;; esac
        if printf '%s\n' "$changed" | grep -qxF "$path"; then
          new="$new$line
"
        else old=$((old + 1)); fi
      done <<LINES
$violations
LINES
      if [ -n "$new" ]; then
        report boundaries FAIL "violations in changed files ($old more elsewhere):"
        printf '%s' "$new" | sed -E 's#node_modules/\.pnpm/[^/]+/node_modules/#npm:#'
      else
        report boundaries PASS "none in changed files ($old older violations elsewhere)"
      fi
    fi
  else
    report boundaries SKIP "depcruise not installed in server/"
  fi
fi

if active server-integration server; then
  if [ "$it" = 0 ]; then
    if [ "$fast" = 1 ]; then report server-integration SKIP "--fast (no integration suite)"; else report server-integration SKIP "--no-it"; fi
  elif ! docker info >/dev/null 2>&1; then
    report server-integration SKIP "Docker not available"
  else
    run server-integration server isolated ./node_modules/.bin/vitest run .it.test
  fi
fi

if [ -n "$only_check" ] && [ "$ran" = 0 ]; then
  report "$only_check" FAIL "no such check, or its package is not selected"
fi

echo "logs: $out"
if [ "$failed" = 0 ] && [ "$realskip" = 0 ] && [ -n "$cachefile" ] && [ -f "$out/summary.txt" ]; then
  mkdir -p "$cachedir" && cp "$out/summary.txt" "$cachefile"
fi
exit $failed
