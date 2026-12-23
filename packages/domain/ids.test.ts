import { describe, expect, expectTypeOf, it } from 'vitest'

import { integers, strings, uint32s } from './__fixtures__/samples'
import {
  parseActId,
  parseAlertId,
  parseAttemptId,
  parseExerciseId,
  parseLearnerId,
  parseLectureId,
  parseMessageId,
  parseModuleId,
  parseSeed,
  parseStakeholderId,
  type ActId,
  type AlertId,
  type AttemptId,
  type ExerciseId,
  type LearnerId,
  type LectureId,
  type MessageId,
  type ModuleId,
  type Seed,
  type StakeholderId,
} from './ids'
import type { ParseIssue } from './parse'
import { isErr, isOk, ok, type Result } from './result'

type StringIdParser = (raw: unknown) => Result<string, readonly ParseIssue[]>

describe('branded identifiers', () => {
  const stringIds: readonly (readonly [string, StringIdParser])[] = [
    ['LearnerId', parseLearnerId],
    ['ExerciseId', parseExerciseId],
    ['AttemptId', parseAttemptId],
    ['AlertId', parseAlertId],
    ['MessageId', parseMessageId],
    ['StakeholderId', parseStakeholderId],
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

  it.each(stringIds)(
    '%s accepts every generated non-empty string and rejects generated non-strings',
    (_name, parse) => {
      strings(11).forEach((raw) => {
        expect(parse(raw)).toEqual(ok(raw))
      })
      integers(12).forEach((n) => {
        expect(isErr(parse(n))).toBe(true)
        expect(isErr(parse({ id: n }))).toBe(true)
      })
    }
  )

  it('Seed parses an unsigned 32-bit integer and nothing else', () => {
    expect(parseSeed(0)).toEqual(ok(0))
    expect(parseSeed(0xffffffff)).toEqual(ok(0xffffffff))
    expect(isErr(parseSeed(-1))).toBe(true)
    expect(isErr(parseSeed(0x100000000))).toBe(true)
    expect(isErr(parseSeed(1.5))).toBe(true)
    expect(isErr(parseSeed(Number.NaN))).toBe(true)
    expect(isErr(parseSeed('1'))).toBe(true)
  })

  it('Seed accepts every generated uint32 and rejects negatives, overflows, fractions, and strings', () => {
    uint32s(6).forEach((n) => {
      expect(parseSeed(n)).toEqual(ok(n))
      expect(isOk(parseSeed(0x100000000 + n))).toBe(false)
    })
    integers(6).forEach((n) => {
      expect(isOk(parseSeed(-Math.abs(n) - 1))).toBe(false)
      expect(isOk(parseSeed(Math.abs(n) + 0.5))).toBe(false)
      expect(isOk(parseSeed(String(n >>> 0)))).toBe(false)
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
    expectTypeOf<AlertId>().not.toExtend<MessageId>()
    expectTypeOf<MessageId>().not.toExtend<StakeholderId>()
    expectTypeOf<StakeholderId>().not.toExtend<AlertId>()
    expectTypeOf<string>().not.toExtend<AlertId>()
    expectTypeOf<string>().not.toExtend<MessageId>()
    expectTypeOf<string>().not.toExtend<StakeholderId>()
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
