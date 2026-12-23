#! /usr/bin/env bash

# Proves scripts/changed-checks.bash skips only what a change cannot affect,
# and runs everything for a path it does not know.

set -euo pipefail

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
    cat <<'USAGE'
Usage: scripts/changed-checks-test.bash

Feeds scripts/changed-checks.bash lists of changed paths and compares the
checks it turns on with the ones each list needs.

Run `make test/changed-checks` to get the same.
USAGE
    exit 0
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${REPO_ROOT}/scripts/changed-checks.bash"

ALL="code e2e audit workflows scripts"
failures=0

# expect <name> <checks that must be on, space-separated> <path>...
expect() {
    local name="$1" want="$2" got
    shift 2
    got="$(printf '%s\n' "$@" | "${SCRIPT}" | { grep '=true$' || true; } | cut -d= -f1 | tr '\n' ' ' | sed 's/ $//')"
    if [[ "${got}" == "${want}" ]]; then
        echo "ok: ${name}"
    else
        echo "FAIL: ${name}: wanted '${want}', got '${got}'"
        failures=$((failures + 1))
    fi
}

expect "docs only runs none of the optional checks" "" docs/curriculum.md docs/decisions/0001-x.md README.md AGENTS.md
expect "the site runs the code checks and the browser tests" "code e2e" apps/web/src/academy/App.tsx
expect "a page runs the code checks and the browser tests" "code e2e" apps/web/play.html
expect "a browser test runs the code checks and the browser tests" "code e2e" apps/web/e2e/phase1.spec.ts
expect "the web vite config runs the code checks and the browser tests" "code e2e" apps/web/vite.config.ts
expect "the web package manifest also runs audit" "code e2e audit" apps/web/package.json
expect "the engine runs the code checks and the browser tests" "code e2e" packages/engine/story/types.ts
expect "a lesson brief inside apps/web/src/ is code, not docs" "code e2e" apps/web/src/course/lessons/briefs/inkwell-boxes.md
expect "the mission box runs the code checks" "code" images/linux/missions.test.ts
expect "a script runs the script tests" "scripts" scripts/smoke-site.bash
expect "a hook runs the script tests" "scripts" git/hooks/pre-commit
expect "docs and the engine together run the engine's checks" "code e2e" docs/authoring.md packages/engine/index.ts
expect "a workflow runs everything" "${ALL}" .github/workflows/ci.yml
expect "the lockfile runs everything" "${ALL}" package-lock.json
expect "the Makefile runs everything" "${ALL}" Makefile
expect "a root config runs everything" "${ALL}" cspell.json
expect "the domain package runs the code checks and the browser tests" "code e2e" packages/domain/placeholder.ts
expect "the content package runs the code checks and the browser tests" "code e2e" packages/content/placeholder.ts
expect "a package this list does not know runs everything" "${ALL}" packages/game/index.ts
expect "a folder this list does not know runs everything" "${ALL}" tracks/git/src/main.tsx
expect "a markdown file in an unknown folder runs everything" "${ALL}" tracks/git/README.md
expect "one unknown path among known ones runs everything" "${ALL}" docs/authoring.md apps/web/src/main.tsx renovate.json
expect "a path git had to quote runs everything" "${ALL}" '"docs/caf\303\251.md"'

if [[ "$(printf '' | "${SCRIPT}" | grep -c '=false$')" != 5 ]]; then
    echo "FAIL: an empty change should turn every optional check off"
    failures=$((failures + 1))
else
    echo "ok: an empty change turns every optional check off"
fi

if ! grep -q '^test/changed-checks:.*##' "${REPO_ROOT}/Makefile"; then
    echo "FAIL: make help does not list test/changed-checks"
    failures=$((failures + 1))
fi

if [[ "${failures}" -gt 0 ]]; then
    echo "changed-checks-test: ${failures} failed"
    exit 1
fi
echo "changed-checks-test: all passed"
