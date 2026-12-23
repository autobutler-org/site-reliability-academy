#!/usr/bin/env node

// Fails when an answer key that is not marked `"sample": true` is in this repository.
// Real answer keys live in the private sra-assessments repository (docs/design/repo-layout.md).
// `make check/answer-keys` runs it; scripts/check-answer-keys-test.bash tests it.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { runnerImport } from 'vite'

if (process.argv[2] === '-h' || process.argv[2] === '--help') {
  console.log(`Usage: scripts/check-answer-keys.mjs [directory]

Reads every .json file git tracks, or would track, in the directory (this
repository by default) and looks through each one, at any depth, for a value
that matches the answer-key schema in packages/domain/contract/answerKey.ts.

Exits 1 and prints one line per answer key that is not marked "sample": true,
naming the file and the field. The only answer keys this repository may hold
are the samples under __fixtures__/.

Files .gitignore lists are not read, so a local checkout of the private
repository in private/ passes. A file added with \`git add --force\` is read.`)
  process.exit(0)
}

const repo = resolve(import.meta.dirname, '..')
const root = resolve(process.argv[2] ?? repo)

const listed = execFileSync(
  'git',
  ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
)

function read(file) {
  try {
    return [{ file, raw: JSON.parse(readFileSync(join(root, file), 'utf8')) }]
  } catch {
    return []
  }
}

const files = listed
  .split('\0')
  .filter((file) => file.endsWith('.json'))
  .sort()
  .flatMap(read)

const { module } = await runnerImport(join(repo, 'packages/content/parse.ts'), {
  root: repo,
  configFile: false,
  logLevel: 'silent',
})

const leaks = module.unsampledAnswerKeys(files).map(module.formatFileError)

if (leaks.length > 0) {
  console.error('Answer keys that are not samples:\n')
  leaks.forEach((leak) => console.error(`  ${leak}`))
  console.error(
    '\nRemove them from this repository (and from the commit). Real answer keys go in the private sra-assessments repository; a local copy belongs in private/, which .gitignore lists.'
  )
  process.exit(1)
}

console.log(`No answer key outside the samples (${files.length} JSON files read).`)
