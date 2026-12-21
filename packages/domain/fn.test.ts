import { describe, expect, expectTypeOf, it } from 'vitest'

import { functions, integers } from './__fixtures__/samples'
import { flow, pipe } from './fn'

const increment = (n: number): number => n + 1
const double = (n: number): number => n * 2

describe('pipe', () => {
  it('returns the value when there is nothing to apply', () => {
    expect(pipe(3)).toBe(3)
  })

  it('applies each function to the result of the one before, left to right', () => {
    expect(pipe(3, increment)).toBe(4)
    expect(pipe(3, increment, double)).toBe(8)
    expect(pipe(3, double, increment)).toBe(7)
    expect(pipe(1, increment, increment, increment, increment, increment, increment, double)).toBe(
      14
    )
  })

  it('carries the type through each step', () => {
    const piped = pipe(
      3,
      increment,
      String,
      (text) => text.length,
      (length) => length > 0
    )
    expect(piped).toBe(true)
    expectTypeOf(piped).toEqualTypeOf<boolean>()
  })
})

describe('flow', () => {
  it('composes functions left to right', () => {
    expect(flow(increment)(3)).toBe(4)
    expect(flow(increment, double)(3)).toBe(8)
    expect(flow(double, increment)(3)).toBe(7)
    expect(flow(increment, increment, increment, increment, increment, double)(1)).toBe(12)
  })

  it('lets the first function take several arguments', () => {
    const add = (a: number, b: number): number => a + b
    const addThenDescribe = flow(add, double, String)
    expect(addThenDescribe(2, 3)).toBe('10')
    expectTypeOf(addThenDescribe).toEqualTypeOf<(a: number, b: number) => string>()
  })
})

describe('pipe and flow laws, over many inputs', () => {
  const samples = integers(5)

  it('pipe(x, f, g) is g(f(x))', () => {
    samples.forEach((n) =>
      functions.forEach((f) => functions.forEach((g) => expect(pipe(n, f, g)).toBe(g(f(n)))))
    )
  })

  it('flow(f, g)(x) is pipe(x, f, g)', () => {
    samples.forEach((n) =>
      functions.forEach((f) => functions.forEach((g) => expect(flow(f, g)(n)).toBe(pipe(n, f, g))))
    )
  })

  it('flow is associative', () => {
    const [f, g, h] = [increment, double, (n: number) => n - 7]
    samples.forEach((n) => {
      expect(flow(flow(f, g), h)(n)).toBe(flow(f, g, h)(n))
      expect(flow(f, flow(g, h))(n)).toBe(flow(f, g, h)(n))
    })
  })
})
