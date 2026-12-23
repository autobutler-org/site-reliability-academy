#! /usr/bin/env bash

# Proves scripts/check-answer-keys.mjs fails on an answer key that is not a
# sample and passes the samples. A fixture git repo stands in for this one.

set -euo pipefail

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
    cat <<'USAGE'
Usage: scripts/check-answer-keys-test.bash

Runs scripts/check-answer-keys.mjs against a temporary git repo holding copies
of the sample answer key in packages/domain/__fixtures__/scenarios: the sample
passes, and the same key with its "sample" mark set to false or removed fails
and is named, wherever it sits and however deep in a file. A key in an ignored
private/ folder passes. Also checks this repository itself passes.

Run `make test/answer-keys` to get the same.
USAGE
    exit 0
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="${REPO_ROOT}/scripts/check-answer-keys.mjs"
SAMPLE="${REPO_ROOT}/packages/domain/__fixtures__/scenarios/module-outage.key.json"

if [[ ! -d "${REPO_ROOT}/node_modules/vite" ]]; then
    echo "check-answer-keys-test: vite is not installed. Run 'npm ci' (or 'make test/answer-keys') first."
    exit 1
fi

FIXTURE="$(mktemp -d "${TMPDIR:-/tmp}/check-answer-keys-test.XXXXXX")"
trap 'rm -rf "${FIXTURE}"' EXIT

git -C "${FIXTURE}" init -q -b main

failures=0

# expect EXIT TEXT LABEL runs the check on DIRECTORY, the fixture by default.
expect() {
    local want_exit="$1" want_text="$2" label="$3" directory="${4:-${FIXTURE}}" out code=0
    out="$("${SCRIPT}" "${directory}" 2>&1)" || code=$?
    if [[ "${code}" -ne "${want_exit}" ]]; then
        echo "FAIL ${label}: exit ${code}, want ${want_exit}"
        printf '%s\n' "${out}" | sed 's/^/    /'
        failures=$((failures + 1))
        return
    fi
    if [[ -n "${want_text}" && "${out}" != *"${want_text}"* ]]; then
        echo "FAIL ${label}: output missing '${want_text}'"
        printf '%s\n' "${out}" | sed 's/^/    /'
        failures=$((failures + 1))
        return
    fi
    echo "ok ${label}"
}

fresh() {
    git -C "${FIXTURE}" rm -rf --quiet --cached . >/dev/null 2>&1 || true
    find "${FIXTURE}" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
}

real_key() {
    sed 's/"sample": true/"sample": false/' "${SAMPLE}"
}

unmarked_key() {
    grep -v '"sample":' "${SAMPLE}"
}

if ! grep -q '"sample": true' "${SAMPLE}"; then
    echo "FAIL the sample answer key is not marked \"sample\": true"
    failures=$((failures + 1))
fi

expect 0 "No answer key" "an empty repository"

fresh
mkdir -p "${FIXTURE}/packages/domain/__fixtures__"
cp "${SAMPLE}" "${FIXTURE}/packages/domain/__fixtures__/key.json"
expect 0 "No answer key" "a sample under __fixtures__"

fresh
mkdir -p "${FIXTURE}/content"
real_key >"${FIXTURE}/content/outage.json"
expect 1 "content/outage.json: (root): an answer key" "a key marked sample: false outside __fixtures__"

fresh
unmarked_key >"${FIXTURE}/outage.json"
expect 1 "outage.json: (root)" "a key with no sample mark"

fresh
mkdir -p "${FIXTURE}/packages/domain/__fixtures__"
real_key >"${FIXTURE}/packages/domain/__fixtures__/key.json"
expect 1 "__fixtures__/key.json" "a key marked sample: false under __fixtures__"

fresh
{
    printf '{ "version": 1, "keys": [\n'
    cat "${SAMPLE}"
    printf ',\n'
    real_key
    printf '] }\n'
} >"${FIXTURE}/bundle.json"
expect 1 "bundle.json: keys.1: an answer key" "a key nested in a larger file"

fresh
real_key >"${FIXTURE}/staged.json"
git -C "${FIXTURE}" add -- staged.json
expect 1 "staged.json" "a staged key"

fresh
printf 'private/\n' >"${FIXTURE}/.gitignore"
mkdir -p "${FIXTURE}/private"
real_key >"${FIXTURE}/private/outage.json"
expect 0 "No answer key" "a key in the ignored private/ folder"

git -C "${FIXTURE}" add --force -- private/outage.json
expect 1 "private/outage.json" "a key force-added from private/"

fresh
printf '{ "causalChain": [' >"${FIXTURE}/broken.json"
printf '{ "sample": false, "causalChain": [] }\n' >"${FIXTURE}/other.json"
expect 0 "No answer key" "files that are not JSON or not answer keys"

expect 0 "No answer key" "this repository" "${REPO_ROOT}"

if [[ "${failures}" -ne 0 ]]; then
    echo "check-answer-keys-test: ${failures} failed"
    exit 1
fi
echo "check-answer-keys-test: all passed"
