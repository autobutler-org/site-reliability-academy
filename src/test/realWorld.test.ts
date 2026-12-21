import { afterEach, describe, expect, it, vi } from 'vitest'

import { takeTouched } from './realWorld'

const touches: readonly (readonly [string, () => unknown])[] = [
  ['the real network (fetch)', () => fetch('https://example.com/')],
  ['the real network (WebSocket)', () => new WebSocket('wss://example.com/')],
  ['the real clock (Date.now())', () => Date.now()],
  ['the real clock (new Date())', () => new Date()],
  ['the real clock (Date())', () => Date()],
  ['real randomness (Math.random())', () => Math.random()],
  ['real randomness (crypto.getRandomValues())', () => crypto.getRandomValues(new Uint8Array(1))],
  ['real randomness (crypto.randomUUID())', () => crypto.randomUUID()],
]

describe('the real-world guard', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it.each(touches)('fails a test that touches %s', (what, touch) => {
    expect(touch).toThrow(`A test touched ${what}.`)
    expect(takeTouched()).toEqual([what])
  })

  it('still fails a test that swallowed the error', () => {
    expect(() => Math.random()).toThrow()
    expect(() => Date.now()).toThrow()
    expect(takeTouched()).toEqual([
      'real randomness (Math.random())',
      'the real clock (Date.now())',
    ])
  })

  it('allows a date built from a fixed instant', () => {
    const date = new Date('2026-01-02T03:04:05Z')
    expect(date).toBeInstanceOf(Date)
    expect(date.toISOString()).toBe('2026-01-02T03:04:05.000Z')
    expect(Date.UTC(2026, 0, 2)).toBe(1767312000000)
  })

  it('allows a faked clock and faked randomness', () => {
    vi.setSystemTime(1000)
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    expect(Date.now()).toBe(1000)
    expect(new Date().getTime()).toBe(1000)
    expect(Math.random()).toBe(0.5)
  })

  it('refuses fake timers that would start from the real clock', () => {
    expect(() => vi.useFakeTimers()).toThrow('the real clock (Date.now())')
    expect(takeTouched()).toEqual(['the real clock (Date.now())'])
  })

  it('is back in force once the fakes are gone', () => {
    expect(() => Date.now()).toThrow('the real clock')
    expect(() => Math.random()).toThrow('real randomness')
    expect(takeTouched()).toHaveLength(2)
  })
})
