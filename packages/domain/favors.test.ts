import { describe, expect, expectTypeOf, it } from 'vitest'

import type { Outcome } from './contract'
import type { Grade } from './course'
import {
  FavorOutcomeSchema,
  parseFavorId,
  parseFavorRecord,
  type FavorOutcome,
  type FavorRecord,
} from './favors'

const favor = {
  id: 'favor-1',
  attemptId: 'attempt-1',
  coworkerId: 'support-lead',
  ask: 'Can you look at my dashboard query when you have a minute?',
  outcome: 'taught',
  recordedAt: 1_700_000_000_000,
}

describe('favors', () => {
  it('parses a favor id and rejects an empty one', () => {
    expect(parseFavorId('favor-1').kind).toBe('ok')
    expect(parseFavorId('').kind).toBe('err')
  })

  it('parses a favor record with every outcome', () => {
    FavorOutcomeSchema.options.forEach((outcome) => {
      expect(parseFavorRecord({ ...favor, outcome })).toEqual({
        kind: 'ok',
        value: { ...favor, outcome },
      })
    })
    expect(FavorOutcomeSchema.options).toEqual(['ignored', 'declined_well', 'helped', 'taught'])
  })

  it('rejects a favor that carries a grade outcome or is missing a field', () => {
    expect(parseFavorRecord({ ...favor, outcome: 'passed' }).kind).toBe('err')
    expect(parseFavorRecord({ ...favor, outcome: 'failed' }).kind).toBe('err')
    expect(parseFavorRecord({ ...favor, ask: '' }).kind).toBe('err')
    expect(parseFavorRecord({ ...favor, coworkerId: undefined }).kind).toBe('err')
  })

  it('is no grade: a favor cannot be passed where a grade is taken', () => {
    expectTypeOf<FavorRecord>().not.toExtend<Grade>()
    expectTypeOf<Grade>().not.toExtend<FavorRecord>()
    expectTypeOf<Extract<FavorOutcome, Outcome>>().toEqualTypeOf<never>()
    expectTypeOf<FavorRecord>().not.toHaveProperty('exerciseId')
  })
})
