#! /usr/bin/env bash

# Proves scripts/changed-checks.bash skips only what a change cannot affect,
# and runs everything for a path it does not know.

set -euo pipefail

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
    cat <<'USAGE'
Usage: scripts/changed-checks-test.bash

Feeds scripts/changed-checks.bash lists of changed paths and compares the
checks and the tracks it turns on with the ones each list needs. The tracks
are two made-up ones, git and operators, and a folder that is not a track.

Run `make test/changed-checks` to get the same.
USAGE
    exit 0
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${REPO_ROOT}/scripts/changed-checks.bash"

ALL="code e2e audit workflows scripts"
NO_TRACKS='tracks=[]'
GIT='tracks=["git"]'
OPERATORS='tracks=["operators"]'
BOTH='tracks=["git","operators"]'
failures=0

CHANGED_CHECKS_TRACKS_DIR="$(mktemp -d)"
export CHANGED_CHECKS_TRACKS_DIR
trap 'rm -rf "${CHANGED_CHECKS_TRACKS_DIR}"' EXIT
mkdir "${CHANGED_CHECKS_TRACKS_DIR}"/{git,operators,drafts}
touch "${CHANGED_CHECKS_TRACKS_DIR}"/{git,operators}/package.json

# on <output of the script>: the checks that are on, then the tracks line
on() {
    { grep -e '=true$' -e '^tracks=' || true; } | sed 's/=true$//' | tr '\n' ' ' | sed 's/ $//'
}

# expect <name> <checks that must be on, space-separated> <tracks line> <path>...
expect() {
    local name="$1" want="${2:+$2 }$3" got
    shift 3
    got="$(printf '%s\n' "$@" | "${SCRIPT}" | on)"
    if [[ "${got}" == "${want}" ]]; then
        echo "ok: ${name}"
    else
        echo "FAIL: ${name}: wanted '${want}', got '${got}'"
        failures=$((failures + 1))
    fi
}

expect "docs only runs none of the optional checks" "" "${NO_TRACKS}" docs/curriculum.md docs/decisions/0001-x.md README.md AGENTS.md
expect "the site runs the code checks and the browser tests" "code e2e" "${NO_TRACKS}" apps/web/src/academy/App.tsx
expect "a page runs the code checks and the browser tests" "code e2e" "${NO_TRACKS}" apps/web/play.html
expect "a browser test runs the code checks and the browser tests" "code e2e" "${NO_TRACKS}" apps/web/e2e/phase1.spec.ts
expect "the web vite config runs the code checks and the browser tests" "code e2e" "${NO_TRACKS}" apps/web/vite.config.ts
expect "the web package manifest also runs audit" "code e2e audit" "${NO_TRACKS}" apps/web/package.json
expect "a lesson brief inside apps/web/src/ is code, not docs" "code e2e" "${NO_TRACKS}" apps/web/src/course/lessons/briefs/inkwell-boxes.md
expect "the engine runs the site's checks and every track" "code e2e" "${BOTH}" packages/engine/story/types.ts
expect "the domain package runs the site's checks and every track" "code e2e" "${BOTH}" packages/domain/placeholder.ts
expect "the content package runs the site's checks and every track" "code e2e" "${BOTH}" packages/content/placeholder.ts
expect "a package added later runs the site's checks and every track" "code e2e" "${BOTH}" packages/game/index.ts
expect "docs and the engine together run the engine's checks" "code e2e" "${BOTH}" docs/authoring.md packages/engine/index.ts
expect "the Git track runs its own checks and nothing else" "" "${GIT}" tracks/git/src/main.tsx
expect "the operator track runs its own checks and nothing else" "" "${OPERATORS}" tracks/operators/content/regions.yaml
expect "a track's docs run that track's checks" "" "${OPERATORS}" tracks/operators/docs/authoring.md
expect "a track's package manifest also runs audit" "audit" "${GIT}" tracks/git/package.json
expect "two tracks run both, in the order of their names" "" "${BOTH}" tracks/operators/src/sim/index.ts tracks/git/e2e/smoke.spec.ts
expect "a track and the site run the track and the site" "code e2e" "${GIT}" tracks/git/src/main.tsx apps/web/src/main.tsx
expect "a folder under tracks/ with no package.json runs everything" "${ALL}" "${BOTH}" tracks/drafts/notes.ts
expect "a deleted track runs everything" "${ALL}" "${BOTH}" tracks/gone/src/main.tsx
expect "a track name that would need quoting runs everything" "${ALL}" "${BOTH}" 'tracks/a b/src/main.tsx'
expect "a file directly in tracks/ runs everything" "${ALL}" "${BOTH}" tracks/README.md
expect "the mission box runs the code checks" "code" "${NO_TRACKS}" images/linux/missions.test.ts
expect "a script runs the script tests" "scripts" "${NO_TRACKS}" scripts/smoke-site.bash
expect "a hook runs the script tests" "scripts" "${NO_TRACKS}" git/hooks/pre-commit
expect "a workflow runs everything" "${ALL}" "${BOTH}" .github/workflows/ci.yml
expect "the lockfile runs everything" "${ALL}" "${BOTH}" package-lock.json
expect "the Makefile runs everything" "${ALL}" "${BOTH}" Makefile
expect "a root config runs everything" "${ALL}" "${BOTH}" cspell.json
expect "a folder this list does not know runs everything" "${ALL}" "${BOTH}" tools/x.mjs
expect "a markdown file in an unknown folder runs everything" "${ALL}" "${BOTH}" tools/README.md
expect "one unknown path among known ones runs everything" "${ALL}" "${BOTH}" docs/authoring.md apps/web/src/main.tsx renovate.json
expect "a path git had to quote runs everything" "${ALL}" "${BOTH}" '"docs/caf\303\251.md"'

if [[ "$(printf '' | "${SCRIPT}" | tr '\n' ' ')" != "code=false e2e=false audit=false workflows=false scripts=false ${NO_TRACKS} " ]]; then
    echo "FAIL: an empty change should turn every optional check and every track off"
    failures=$((failures + 1))
else
    echo "ok: an empty change turns every optional check and every track off"
fi

if [[ "$("${SCRIPT}" --all </dev/null | on)" != "${ALL} ${BOTH}" ]]; then
    echo "FAIL: --all should turn every check and every track on"
    failures=$((failures + 1))
else
    echo "ok: --all turns every check and every track on"
fi

if [[ "$(CHANGED_CHECKS_TRACKS_DIR="${CHANGED_CHECKS_TRACKS_DIR}/none" "${SCRIPT}" --all | on)" != "${ALL} ${NO_TRACKS}" ]]; then
    echo "FAIL: a repository with no tracks should name none"
    failures=$((failures + 1))
else
    echo "ok: a repository with no tracks names none"
fi

for target in test/changed-checks check/track test/e2e/track; do
    if ! grep -q "^${target}:.*##" "${REPO_ROOT}/Makefile"; then
        echo "FAIL: make help does not list ${target}"
        failures=$((failures + 1))
    fi
done

if [[ "${failures}" -gt 0 ]]; then
    echo "changed-checks-test: ${failures} failed"
    exit 1
fi
echo "changed-checks-test: all passed"
