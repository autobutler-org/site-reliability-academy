import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'

import { integers, strings } from './__fixtures__/samples'
import { parseWith, type ParseIssue } from './parse'
import { err, isErr, isOk, ok, type Result } from './result'

const PointSchema = z.object({ x: z.number(), y: z.number() }).readonly()
const parsePoint = parseWith(PointSchema)

describe('parseWith', () => {
  it('returns the typed value when the data fits the schema', () => {
    const parsed = parsePoint({ x: 1, y: 2 })
    expect(parsed).toEqual(ok({ x: 1, y: 2 }))
    expectTypeOf(parsed).toEqualTypeOf<Result<z.infer<typeof PointSchema>, readonly ParseIssue[]>>()
  })

  it('returns every issue with its path when the data does not fit', () => {
    const parsed = parsePoint({ x: 'one' })
    expect(isErr(parsed)).toBe(true)
    expect(isErr(parsed) ? parsed.error.map((issue) => issue.path) : []).toEqual([['x'], ['y']])
  })

  it('returns an error rather than throwing on data of the wrong kind', () => {
    expect(parsePoint(null)).toMatchObject(err([{ path: [] }]))
    expect(parsePoint(undefined)).toMatchObject(err([{ path: [] }]))
  })

  it('returns the transformed output of a schema that transforms', () => {
    expect(parseWith(z.string().transform((text) => text.length))('four')).toEqual(ok(4))
  })
})

describe('parseWith laws, over many inputs', () => {
  const xs = integers(21)
  const ys = integers(22)
  const texts = strings(23)

  const mixedInputs: readonly unknown[] = xs.map((x, index) => {
    const y = ys[index] ?? 0
    const text = texts[index] ?? 'a'
    switch (Math.abs(x) % 5) {
      case 0:
        return { x, y }
      case 1:
        return { x: text, y }
      case 2:
        return { x }
      case 3:
        return text
      default:
        return index % 2 === 0 ? null : [x, y]
    }
  })

  it('agrees with safeParse on every generated input and never throws', () => {
    mixedInputs.forEach((raw) => {
      const expected = PointSchema.safeParse(raw)
      const actual = parsePoint(raw)
      expect(actual).toEqual(expected.success ? ok(expected.data) : err(expected.error.issues))
    })
  })

  it('is idempotent on valid outputs and reports at least one issue on every failure', () => {
    mixedInputs.forEach((raw) => {
      const first = parsePoint(raw)
      if (isOk(first)) {
        expect(parsePoint(first.value)).toEqual(first)
      } else {
        expect(first.error.length).toBeGreaterThan(0)
      }
    })
  })
})
