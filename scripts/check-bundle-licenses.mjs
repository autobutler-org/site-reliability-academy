#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'

import { build } from 'vite'

const ALLOWED = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD'])
const NODE_MODULES = `${sep}node_modules${sep}`

const modules = new Set()
await build({
  configFile: resolve(import.meta.dirname, '../apps/web/vite.config.ts'),
  logLevel: 'silent',
  build: { write: false },
  plugins: [
    {
      name: 'collect-modules',
      generateBundle(_, bundle) {
        for (const output of Object.values(bundle)) {
          if (output.type === 'chunk') Object.keys(output.modules).forEach((id) => modules.add(id))
        }
      },
    },
  ],
})

function packageDirOf(file) {
  const at = file.lastIndexOf(NODE_MODULES)
  if (at < 0) return undefined
  const parts = file.slice(at + NODE_MODULES.length).split(sep)
  return (
    file.slice(0, at + NODE_MODULES.length) +
    parts.slice(0, parts[0].startsWith('@') ? 2 : 1).join(sep)
  )
}

function findPackage(fromDir, name) {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name)
    if (existsSync(join(candidate, 'package.json'))) return candidate
    if (dirname(dir) === dir) return undefined
  }
}

const shipped = new Map()
const missing = []
const queue = [...modules]
  .map((id) => packageDirOf(id.replace(/^\0/, '').split('?')[0]))
  .filter(Boolean)
while (queue.length) {
  const dir = queue.pop()
  if (shipped.has(dir)) continue
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  shipped.set(dir, pkg)
  for (const name of Object.keys(pkg.dependencies ?? {})) {
    const found = findPackage(dir, name)
    if (found) queue.push(found)
    else missing.push(`${pkg.name} depends on ${name}, which isn't installed`)
  }
}

const rows = [...shipped.values()]
  .map((pkg) => ({ name: `${pkg.name}@${pkg.version}`, license: pkg.license ?? 'none' }))
  .sort((a, b) => a.name.localeCompare(b.name))
const width = Math.max(...rows.map((row) => row.name.length))
for (const row of rows) console.log(`${row.name.padEnd(width)}  ${row.license}`)

function allowed(license) {
  const terms = license.replace(/[()]/g, '').trim()
  if (terms.includes(' OR ')) return terms.split(' OR ').some((term) => ALLOWED.has(term.trim()))
  return terms.split(' AND ').every((term) => ALLOWED.has(term.trim()))
}

const refused = rows.filter((row) => !allowed(row.license))
if (refused.length || missing.length) {
  console.log('')
  for (const row of refused)
    console.log(`Refused: ${row.name}: ${row.license} isn't on the allowed list`)
  for (const line of missing) console.log(`Missing: ${line}`)
  console.log(`\nAllowed: ${[...ALLOWED].join(', ')}. Anything else needs a maintainer's decision.`)
  process.exit(1)
}
console.log(
  `\n${rows.length} packages in the build or depended on by it, all under ${[...ALLOWED].join(', ')}`
)
