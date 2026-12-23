import { describe, expect, it } from 'vitest'

import {
  IDLE_PLACEMENT,
  reducePlacement,
  type PlacementEvent,
  type PlacementRun,
} from './placement'

const ITEMS = [
  { id: 'first', seed: 11 },
  { id: 'second', seed: 12 },
  { id: 'third', seed: 13 },
]

const play = (needed: number, answers: readonly boolean[]): PlacementRun =>
  answers.reduce<PlacementRun>(
    (run, passed) => reducePlacement(run, { type: 'answered', passed }),
    reducePlacement(IDLE_PLACEMENT, { type: 'started', items: ITEMS, needed })
  )

describe('a placement check run', () => {
  it('starts on the first item with the seeds it was given', () => {
    expect(play(3, [])).toEqual({
      status: 'playing',
      items: ITEMS,
      needed: 3,
      passed: 0,
      current: 0,
    })
  })

  it('moves to the next item after a pass, and passes once enough are passed', () => {
    expect(play(3, [true])).toMatchObject({ status: 'playing', current: 1, passed: 1 })
    expect(play(3, [true, true, true])).toEqual({
      status: 'passed',
      items: ITEMS,
      needed: 3,
      passed: 3,
    })
  })

  it('passes early when fewer than all are needed', () => {
    expect(play(2, [true, true])).toMatchObject({ status: 'passed', passed: 2 })
  })

  it('carries on after a miss while enough items are left', () => {
    expect(play(2, [false])).toMatchObject({ status: 'playing', current: 1, passed: 0 })
    expect(play(2, [false, true, true])).toMatchObject({ status: 'passed', passed: 2 })
  })

  it('fails as soon as the items left cannot reach the number needed', () => {
    expect(play(3, [false])).toEqual({ status: 'failed', items: ITEMS, needed: 3, passed: 0 })
    expect(play(2, [true, false, false])).toMatchObject({ status: 'failed', passed: 1 })
  })

  it('ignores an answer before it starts and after it ends, and a second start', () => {
    expect(reducePlacement(IDLE_PLACEMENT, { type: 'answered', passed: true })).toBe(IDLE_PLACEMENT)
    const failed = play(3, [false])
    expect(reducePlacement(failed, { type: 'answered', passed: true })).toBe(failed)
    const passed = play(1, [true])
    expect(reducePlacement(passed, { type: 'answered', passed: false })).toBe(passed)
    const playing = play(3, [true])
    expect(reducePlacement(playing, { type: 'started', items: ITEMS, needed: 1 })).toBe(playing)
  })

  it('throws on an event the types do not allow', () => {
    const stray: unknown = { type: 'skipped' }
    // @ts-expect-error -- a value the types do not allow, as bad data past a boundary would be
    const event: PlacementEvent = stray
    expect(() => reducePlacement(IDLE_PLACEMENT, event)).toThrow('Unhandled case')
  })
})
