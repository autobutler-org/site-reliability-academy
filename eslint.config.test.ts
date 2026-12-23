import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

const eslint = new ESLint({ cwd: import.meta.dirname })

const lint = async (file: string, code: string) => {
  const [result] = await eslint.lintText(code, { filePath: file })
  return (result?.messages ?? []).map(({ ruleId, message }) => ({ ruleId, message }))
}

const domain = 'packages/domain/__fixtures__/lint-target.ts'
const content = 'packages/content/__fixtures__/lint-target.ts'
const engine = 'packages/engine/bad.ts'
const course = 'apps/web/src/course/bad.ts'
const progress = 'apps/web/src/progress/progress.ts'
const stateCore = 'apps/web/src/state/reducer.ts'
const stateShell = ['apps/web/src/state/AppStateProvider.tsx', 'apps/web/src/state/interpreter.ts']
const stateStorage = 'apps/web/src/state/storage.ts'
const contract = 'packages/domain/contract/ids.ts'
const page = 'apps/web/src/academy/bad.ts'

const pure = [domain, content, engine, course, progress, stateCore]
const core = [domain, content, stateCore]

const violations = [
  {
    rule: 'no classes',
    files: [page, 'apps/web/e2e/bad.ts', ...pure],
    code: 'export class Score {}\n',
    ruleId: 'no-restricted-syntax',
    message: 'No classes',
  },
  {
    rule: 'no this',
    files: [page, ...pure],
    code: 'export function points() {\n  return this\n}\n',
    ruleId: 'no-restricted-syntax',
    message: 'No `this`',
  },
  {
    rule: 'no let',
    files: core,
    code: 'let points = 0\npoints = 1\nexport const total = points\n',
    ruleId: 'no-restricted-syntax',
    message: 'No `let`',
  },
  {
    rule: 'no mutation of a parameter',
    files: [...core, engine],
    code: 'export const add = (score: { points: number }) => {\n  score.points += 1\n}\n',
    ruleId: 'no-param-reassign',
    message: 'score',
  },
  {
    rule: 'no reassignment of a parameter',
    files: [...core, engine],
    code: 'export const add = (points: number) => {\n  points += 1\n  return points\n}\n',
    ruleId: 'no-param-reassign',
    message: 'points',
  },
  {
    rule: 'readonly fields',
    files: core,
    code: 'export interface Score {\n  points: number\n}\n',
    ruleId: 'no-restricted-syntax',
    message: 'Fields in the core are `readonly`',
  },
  {
    rule: 'readonly arrays',
    files: core,
    code: 'export type Scores = number[]\n',
    ruleId: 'no-restricted-syntax',
    message: 'Arrays in the core are `readonly T[]`',
  },
  {
    rule: 'no throw',
    files: core,
    code: "export const fail = () => {\n  throw new Error('invalid lesson')\n}\n",
    ruleId: 'no-restricted-syntax',
    message: 'Errors are values',
  },
  {
    rule: 'no throwing parse',
    files: core,
    code: 'export const read = (schema: { readonly parse: (raw: string) => string }, raw: string) =>\n  schema.parse(raw)\n',
    ruleId: 'no-restricted-syntax',
    message: 'safeParse',
  },
  ...['fetch', 'localStorage', 'sessionStorage', 'window', 'document'].map((name) => ({
    rule: `no ${name}`,
    files: pure,
    code: `export const edge = ${name}\n`,
    ruleId: 'no-restricted-globals',
    message: name,
  })),
  {
    rule: 'no Date.now',
    files: pure,
    code: 'export const now = () => Date.now()\n',
    ruleId: 'no-restricted-properties',
    message: 'Time is an argument',
  },
  {
    rule: 'no Math.random',
    files: pure,
    code: 'export const roll = () => Math.random()\n',
    ruleId: 'no-restricted-properties',
    message: 'Randomness is an argument',
  },
  {
    rule: 'no new Date() without arguments',
    files: pure,
    code: 'export const now = () => new Date()\n',
    ruleId: 'no-restricted-syntax',
    message: 'Time is an argument',
  },
  ...['react', 'react-dom', 'react-dom/client', 'zustand'].map((name) => ({
    rule: `no ${name} import`,
    files: pure,
    code: `import * as edge from '${name}'\n\nexport const used = edge\n`,
    ruleId: 'no-restricted-imports',
    message: name,
  })),
  {
    rule: 'no import from apps/web/src/',
    files: [domain, content, engine],
    code: "import { tracks } from '../../../apps/web/src/course/course'\n\nexport const used = tracks\n",
    ruleId: 'no-restricted-imports',
    message: 'apps/web/src/',
  },
  {
    rule: 'no zustand in apps/web/src/state',
    files: [...stateShell, stateStorage],
    code: "import { create } from 'zustand'\n\nexport const used = create\n",
    ruleId: 'no-restricted-imports',
    message: 'zustand',
  },
  ...['localStorage', 'sessionStorage'].flatMap((name) => [
    {
      rule: `no ${name} in apps/web/src/state outside storage.ts`,
      files: stateShell,
      code: `export const edge = ${name}\n`,
      ruleId: 'no-restricted-globals',
      message: 'storage.ts',
    },
    {
      rule: `no window.${name} in apps/web/src/state outside storage.ts`,
      files: stateShell,
      code: `export const edge = () => window.${name}\n`,
      ruleId: 'no-restricted-properties',
      message: 'storage.ts',
    },
  ]),
  {
    rule: 'no import from outside packages/domain/contract',
    files: [contract],
    code: "import { parseExerciseId } from '../ids'\n\nexport const used = parseExerciseId\n",
    ruleId: 'no-restricted-imports',
    message: 'graupel-api',
  },
  {
    rule: 'no workspace package import in packages/domain/contract',
    files: [contract],
    code: "import { ok } from '@sra/domain/result'\n\nexport const used = ok\n",
    ruleId: 'no-restricted-imports',
    message: 'graupel-api',
  },
  {
    rule: 'exhaustive switch',
    files: [domain, content],
    code: [
      "type Attempt = { readonly status: 'idle' } | { readonly status: 'graded' }",
      '',
      'export const label = (attempt: Attempt) => {',
      '  switch (attempt.status) {',
      "    case 'idle':",
      "      return 'Not started'",
      '  }',
      '}',
      '',
    ].join('\n'),
    ruleId: '@typescript-eslint/switch-exhaustiveness-check',
    message: 'graded',
  },
].flatMap(({ files, ...violation }) => files.map((file) => ({ file, ...violation })))

const allowed = [
  {
    what: 'readonly data, const, JSON.parse, an exhaustive switch and a dated clock',
    files: core,
    code: [
      'export interface Score {',
      '  readonly points: number',
      '  readonly history: readonly number[]',
      '}',
      '',
      "type Attempt = { readonly status: 'idle' } | { readonly status: 'graded' }",
      '',
      'export const label = (attempt: Attempt) => {',
      '  switch (attempt.status) {',
      "    case 'idle':",
      "      return 'Not started'",
      "    case 'graded':",
      "      return 'Graded'",
      '  }',
      '}',
      '',
      'export const add = (score: Score, points: number): Score => ({',
      '  points: score.points + points,',
      '  history: [...score.history, points],',
      '})',
      '',
      'export const read = (raw: string): unknown => JSON.parse(raw)',
      '',
      'export const isExpired = (expiresAt: string, now: Date) => new Date(expiresAt) < now',
      '',
    ].join('\n'),
  },
  {
    what: 'an invariant check that opts out on its line with a reason',
    files: core,
    code: [
      'export const first = (items: readonly string[]) => {',
      '  const [item] = items',
      '  // eslint-disable-next-line no-restricted-syntax -- the caller checked the list is not empty',
      "  if (item === undefined) throw new Error('empty list')",
      '  return item',
      '}',
      '',
    ].join('\n'),
  },
  {
    what: 'the edge, the clock and randomness in the shell',
    files: [page],
    code: [
      "import { useEffect } from 'react'",
      '',
      'export const shell = { useEffect, fetch, localStorage, document }',
      '',
      'export const seed = () => Math.random() + Date.now() + new Date().getTime()',
      '',
    ].join('\n'),
  },
  {
    what: 'browser storage in the one adapter that owns it',
    files: [stateStorage],
    code: 'export const browserStorage = () => window.localStorage\n',
  },
  {
    what: 'zod and a sibling inside the contract directory',
    files: [contract],
    code: "import { z } from 'zod'\n\nimport { used } from './sibling'\n\nexport const schema = z.object({ used: z.literal(used) })\n",
  },
  {
    what: 'mutable local types and let, which existing code keeps',
    files: [engine, course, progress],
    code: [
      'export interface Score {',
      '  points: number',
      '}',
      '',
      'export const add = (score: Score): Score => {',
      '  let next = { ...score }',
      '  next = { points: next.points + 1 }',
      '  return next',
      '}',
      '',
    ].join('\n'),
  },
].flatMap(({ files, ...sample }) => files.map((file) => ({ file, ...sample })))

describe('the lint rules that hold the functional conventions', () => {
  it.each(violations)('$rule fails lint in $file', async ({ file, code, ruleId, message }) => {
    const found = await lint(file, code)

    expect(found.filter((problem) => problem.ruleId === ruleId)).toContainEqual({
      ruleId,
      message: expect.stringContaining(message),
    })
  })

  it.each(allowed)('$what passes lint in $file', async ({ file, code }) => {
    expect(await lint(file, code)).toEqual([])
  })
})
