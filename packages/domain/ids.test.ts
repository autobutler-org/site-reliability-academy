import { describe, expect, expectTypeOf, it } from 'vitest'

import { integers } from './__fixtures__/samples'
import {
  parseActId,
  parseAttemptId,
  parseExerciseId,
  parseLearnerId,
  parseLectureId,
  parseModuleId,
  parseSeed,
  type ActId,
  type AttemptId,
  type ExerciseId,
  type LearnerId,
  type LectureId,
  type ModuleId,
  type Seed,
} from './ids'
import type { ParseIssue } from './parse'
import { isErr, isOk, ok, type Result } from './result'

type StringIdParser = (raw: unknown) => Result<string, readonly ParseIssue[]>

describe('branded identifiers', () => {
  const stringIds: readonly (readonly [string, StringIdParser])[] = [
    ['LearnerId', parseLearnerId],
    ['ExerciseId', parseExerciseId],
    ['AttemptId', parseAttemptId],
    ['ActId', parseActId],
    ['ModuleId', parseModuleId],
    ['LectureId', parseLectureId],
  ]

  it.each(stringIds)('%s parses a non-empty string and nothing else', (_name, parse) => {
    expect(parse('abc-123')).toEqual(ok('abc-123'))
    expect(isErr(parse(''))).toBe(true)
    expect(isErr(parse(123))).toBe(true)
    expect(isErr(parse(null))).toBe(true)
    expect(isErr(parse(undefined))).toBe(true)
  })

  it('Seed parses an unsigned 32-bit integer and nothing else', () => {
    expect(parseSeed(0)).toEqual(ok(0))
    expect(parseSeed(0xffffffff)).toEqual(ok(0xffffffff))
    expect(isErr(parseSeed(-1))).toBe(true)
    expect(isErr(parseSeed(0x100000000))).toBe(true)
    expect(isErr(parseSeed(1.5))).toBe(true)
    expect(isErr(parseSeed(Number.NaN))).toBe(true)
    expect(isErr(parseSeed('1'))).toBe(true)
  })

  it('Seed accepts every unsigned 32-bit integer and rejects every negative one, over many inputs', () => {
    integers(6).forEach((n) => {
      expect(parseSeed(n >>> 0)).toEqual(ok(n >>> 0))
      expect(isOk(parseSeed(-Math.abs(n) - 1))).toBe(false)
    })
  })

  it('cannot be mixed up with each other or built from a bare value', () => {
    expectTypeOf<LearnerId>().not.toExtend<ExerciseId>()
    expectTypeOf<ExerciseId>().not.toExtend<AttemptId>()
    expectTypeOf<AttemptId>().not.toExtend<LearnerId>()
    expectTypeOf<ActId>().not.toExtend<ModuleId>()
    expectTypeOf<ModuleId>().not.toExtend<LectureId>()
    expectTypeOf<LectureId>().not.toExtend<ExerciseId>()
    expectTypeOf<ExerciseId>().not.toExtend<ActId>()
    expectTypeOf<string>().not.toExtend<ActId>()
    expectTypeOf<string>().not.toExtend<ModuleId>()
    expectTypeOf<string>().not.toExtend<LectureId>()
    expectTypeOf<string>().not.toExtend<LearnerId>()
    expectTypeOf<string>().not.toExtend<ExerciseId>()
    expectTypeOf<string>().not.toExtend<AttemptId>()
    expectTypeOf<number>().not.toExtend<Seed>()
  })

  it('still reads as the value underneath', () => {
    expectTypeOf<LearnerId>().toExtend<string>()
    expectTypeOf<ExerciseId>().toExtend<string>()
    expectTypeOf<AttemptId>().toExtend<string>()
    expectTypeOf<Seed>().toExtend<number>()
  })
})
