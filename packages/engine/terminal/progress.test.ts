import { describe, expect, it } from 'vitest'

import { reduceMissions, startMissions, type MissionsState } from './progress'

const start = (): MissionsState => startMissions(['a', 'b'], (id) => (id === 'a' ? 1 : 2))

describe('mission progress', () => {
  it('starts on the first mission with a seed for each, nothing solved and no hints', () => {
    expect(start()).toEqual({
      ids: ['a', 'b'],
      current: 0,
      records: {
        a: { seed: 1, solved: false, hintsUsed: 0 },
        b: { seed: 2, solved: false, hintsUsed: 0 },
      },
    })
  })

  it('counts hints, marks solved once, and keeps both through a new box', () => {
    const played = [
      { type: 'hint' },
      { type: 'hint' },
      { type: 'solved' },
      { type: 'solved' },
      { type: 'newBox', seed: 9 },
    ] as const
    const state = played.reduce(reduceMissions, start())
    expect(state.records.a).toEqual({ seed: 9, solved: true, hintsUsed: 2 })
    expect(state.records.b).toEqual(start().records.b)
  })

  it('selects a mission in range, and ignores one out of range', () => {
    const second = reduceMissions(start(), { type: 'select', index: 1 })
    expect(second.current).toBe(1)
    expect(reduceMissions(second, { type: 'hint' }).records.b.hintsUsed).toBe(1)
    expect(reduceMissions(second, { type: 'select', index: 5 })).toBe(second)
  })

  it('returns new values and leaves the old state alone', () => {
    const before = start()
    const after = reduceMissions(before, { type: 'hint' })
    expect(after).not.toBe(before)
    expect(before.records.a.hintsUsed).toBe(0)
  })
})
