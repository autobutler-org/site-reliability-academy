#! /usr/bin/env bash

# Decides which of CI's checks a change needs, from the paths it touches.
# .github/actions/changed-checks runs it; scripts/changed-checks-test.bash tests it.

set -euo pipefail

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
    cat <<'USAGE'
Usage: git diff --name-only --no-renames <base> <head> | scripts/changed-checks.bash

Reads changed paths on stdin, one per line, and prints one `<check>=true` or
`<check>=false` line per check, in the form $GITHUB_OUTPUT takes:

  code     lint, types, unit tests with coverage, and the build
  e2e      the Playwright suites
  audit    npm audit of the shipped dependencies
  workflows  actionlint
  scripts  the tests of scripts/ and git/hooks/

Formatting, spelling and the attribution check are not listed: they read every
file or the pull request itself, so CI always runs them.

A path no area claims turns every check on. To add an area, add a line to the
`case` below; a new check also needs a name in CHECKS and a step in ci.yml.
USAGE
    exit 0
fi

CHECKS=(code e2e audit workflows scripts)

declare -A needed
for check in "${CHECKS[@]}"; do
    needed[$check]=false
done

need() {
    local check
    for check in "$@"; do
        needed[$check]=true
    done
}

# One line per area. The first match wins, so a narrower pattern goes above a
# wider one. The two catch-alls at the end are the safety net: the root's
# tooling and configs, .github/, and any folder this list has not heard of
# yet run everything.
while IFS= read -r path; do
    case "${path}" in
        '' | docs/*) ;;
        src/* | e2e/* | index.html | play.html | playwright.config.ts | vite.config.ts) need code e2e ;;
        packages/engine/* | packages/domain/* | packages/content/*) need code e2e ;;
        images/*) need code ;;
        scripts/* | git/*) need scripts ;;
        */*) need "${CHECKS[@]}" ;;
        *.md) ;;
        *) need "${CHECKS[@]}" ;;
    esac
done

for check in "${CHECKS[@]}"; do
    echo "${check}=${needed[$check]}"
done
