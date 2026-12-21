import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'

import { parseWith, type ParseIssue } from './parse'
import { err, isErr, ok, type Result } from './result'

const PointSchema = z.object({ x: z.number(), y: z.number() })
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
