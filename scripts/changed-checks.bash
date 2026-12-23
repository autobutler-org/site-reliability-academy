#! /usr/bin/env bash

# Decides which of CI's checks a change needs, from the paths it touches.
# .github/actions/changed-checks runs it; scripts/changed-checks-test.bash tests it.

set -euo pipefail

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
    cat <<'USAGE'
Usage: git diff --name-only --no-renames <base> <head> | scripts/changed-checks.bash
       scripts/changed-checks.bash --all

Reads changed paths on stdin, one per line, and prints one `<check>=true` or
`<check>=false` line per check, in the form $GITHUB_OUTPUT takes:

  code     lint, types, unit tests with coverage, and the build
  e2e      the Playwright suites
  audit    npm audit of the shipped dependencies
  workflows  actionlint
  scripts  the tests of scripts/ and git/hooks/

Then one `tracks=` line: a JSON array of the tracks whose own checks the change
needs, such as `tracks=["git","operators"]`. A track is a folder under tracks/
with a package.json. A change under tracks/<name>/ needs that track alone; a
change to a package needs the site and every track, since any of them may
import it.

--all reads nothing and turns everything on, every track included. CI uses it
on a push to main and on a manual run.

Formatting, spelling and the attribution check are not listed: they read every
file or the pull request itself, so CI always runs them.

A path no area claims turns every check and every track on. To add an area, add
a line to the `case` below; a new check also needs a name in CHECKS and a step
in ci.yml. A new package or track needs no line.

CHANGED_CHECKS_TRACKS_DIR names the folder to look for tracks in, for the test.
USAGE
    exit 0
fi

CHECKS=(code e2e audit workflows scripts)
TRACKS_DIR="${CHANGED_CHECKS_TRACKS_DIR:-$(dirname "${BASH_SOURCE[0]}")/../tracks}"

# A name goes into a JSON array, a job matrix and a make argument, so a track
# is only a folder whose name needs no quoting in any of them.
TRACKS=()
for manifest in "${TRACKS_DIR}"/*/package.json; do
    name="$(basename "$(dirname "${manifest}")")"
    if [[ -f "${manifest}" && "${name}" =~ ^[a-z0-9-]+$ ]]; then
        TRACKS+=("${name}")
    fi
done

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

# A track that is not in TRACKS is one the change deleted, or a folder that is
# not a track yet: there is nothing of its own to run, so everything runs.
declare -A track_needed
need_track() {
    local track
    for track in "${TRACKS[@]}"; do
        if [[ "${track}" == "$1" ]]; then
            track_needed[$1]=true
            return
        fi
    done
    need_everything
}

need_every_track() {
    local track
    for track in "${TRACKS[@]}"; do
        track_needed[$track]=true
    done
}

need_everything() {
    need "${CHECKS[@]}"
    need_every_track
}

# One line per area. The first match wins, so a narrower pattern goes above a
# wider one. The two catch-alls at the end are the safety net: the root's
# tooling and configs, .github/, and any folder this list has not heard of
# yet run everything.
if [[ "${1:-}" == "--all" ]]; then
    need_everything
else
    while IFS= read -r path; do
        case "${path}" in
            '' | docs/*) ;;
            apps/web/package.json) need code e2e audit ;;
            apps/web/*) need code e2e ;;
            packages/*/*)
                need code e2e
                need_every_track
                ;;
            tracks/*/package.json)
                need audit
                need_track "$(cut -d/ -f2 <<<"${path}")"
                ;;
            tracks/*/*) need_track "$(cut -d/ -f2 <<<"${path}")" ;;
            images/*) need code ;;
            scripts/* | git/*) need scripts ;;
            */*) need_everything ;;
            *.md) ;;
            *) need_everything ;;
        esac
    done
fi

for check in "${CHECKS[@]}"; do
    echo "${check}=${needed[$check]}"
done

tracks_json=""
for track in "${TRACKS[@]}"; do
    if [[ "${track_needed[$track]:-}" == true ]]; then
        tracks_json+="${tracks_json:+,}\"${track}\""
    fi
done
echo "tracks=[${tracks_json}]"
