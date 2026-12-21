import { describe, expect, expectTypeOf, it } from 'vitest'

import { functions, integers, results } from './__fixtures__/samples'
import { pipe } from './fn'
import {
  all,
  err,
  flatMap,
  getOrElse,
  isErr,
  isOk,
  map,
  mapErr,
  match,
  ok,
  type Result,
} from './result'

const identity = <T>(value: T): T => value

const halve = (n: number): Result<number, string> => (n % 2 === 0 ? ok(n / 2) : err(`${n} is odd`))

const positive = (n: number): Result<number, string> =>
  n > 0 ? ok(n) : err(`${n} is not positive`)

describe('Result', () => {
  it('builds plain tagged data', () => {
    expect(ok(1)).toEqual({ kind: 'ok', value: 1 })
    expect(err('nope')).toEqual({ kind: 'err', error: 'nope' })
  })

  it('narrows with isOk and isErr', () => {
    const result: Result<number, string> = halve(4)
    expect(isOk(result)).toBe(true)
    expect(isErr(result)).toBe(false)
    expect(isOk(halve(3))).toBe(false)
    expect(isErr(halve(3))).toBe(true)
    if (isOk(result)) expectTypeOf(result.value).toEqualTypeOf<number>()
  })

  it('maps the value and leaves an error alone', () => {
    expect(pipe(halve(4), map(String))).toEqual(ok('2'))
    expect(pipe(halve(3), map(String))).toEqual(err('3 is odd'))
  })

  it('maps the error and leaves a value alone', () => {
    expect(
      pipe(
        halve(3),
        mapErr((message) => message.length)
      )
    ).toEqual(err(8))
    expect(
      pipe(
        halve(4),
        mapErr((message) => message.length)
      )
    ).toEqual(ok(2))
  })

  it('chains a step that can fail and stops at the first error', () => {
    expect(pipe(halve(8), flatMap(halve))).toEqual(ok(2))
    expect(pipe(halve(6), flatMap(halve))).toEqual(err('3 is odd'))
    expect(pipe(halve(3), flatMap(positive))).toEqual(err('3 is odd'))
  })

  it('widens the error type when a chained step fails differently', () => {
    const chained = pipe(
      halve(4),
      flatMap((n) => (n > 1 ? ok(n) : err(0)))
    )
    expectTypeOf(chained).toEqualTypeOf<Result<number, string | number>>()
  })

  it('folds both cases with match', () => {
    const describeResult = match<number, string, string>({
      ok: (value) => `got ${value}`,
      err: (error) => `failed: ${error}`,
    })
    expect(describeResult(halve(4))).toBe('got 2')
    expect(describeResult(halve(3))).toBe('failed: 3 is odd')
  })

  it('falls back from an error with getOrElse', () => {
    const lengthOfError = getOrElse((error: string) => error.length)
    expect(lengthOfError(halve(4))).toBe(2)
    expect(lengthOfError(halve(3))).toBe(8)
  })

  it('combines a list into one result, keeping order and the first error', () => {
    expect(all([halve(2), halve(4), halve(6)])).toEqual(ok([1, 2, 3]))
    expect(all([halve(2), halve(3), halve(5)])).toEqual(err('3 is odd'))
    expect(all([])).toEqual(ok([]))
  })
})

describe('Result laws, over many inputs', () => {
  const samples = results(1)
  const steps = [halve, positive, (n: number) => ok(n + 1), () => err('always')] as const

  it('has enough of both cases to mean something', () => {
    expect(samples.filter(isOk).length).toBeGreaterThan(50)
    expect(samples.filter(isErr).length).toBeGreaterThan(50)
  })

  it('map with the identity function changes nothing', () => {
    samples.forEach((sample) => expect(pipe(sample, map(identity))).toEqual(sample))
  })

  it('mapErr with the identity function changes nothing', () => {
    samples.forEach((sample) => expect(pipe(sample, mapErr(identity))).toEqual(sample))
  })

  it('mapping twice is mapping the composition', () => {
    samples.forEach((sample) =>
      functions.forEach((f) =>
        functions.forEach((g) =>
          expect(pipe(sample, map(f), map(g))).toEqual(
            pipe(
              sample,
              map((n) => g(f(n)))
            )
          )
        )
      )
    )
  })

  it('flatMap on ok(x) is the function applied to x', () => {
    integers(2).forEach((n) => steps.forEach((f) => expect(pipe(ok(n), flatMap(f))).toEqual(f(n))))
  })

  it('flatMap with ok changes nothing', () => {
    samples.forEach((sample) => expect(pipe(sample, flatMap(ok))).toEqual(sample))
  })

  it('flatMap is associative', () => {
    samples.forEach((sample) =>
      steps.forEach((f) =>
        steps.forEach((g) =>
          expect(pipe(sample, flatMap(f), flatMap(g))).toEqual(
            pipe(
              sample,
              flatMap((n) => pipe(f(n), flatMap(g)))
            )
          )
        )
      )
    )
  })

  it('map is flatMap followed by ok', () => {
    samples.forEach((sample) =>
      functions.forEach((f) =>
        expect(pipe(sample, map(f))).toEqual(
          pipe(
            sample,
            flatMap((n) => ok(f(n)))
          )
        )
      )
    )
  })

  it('match with ok and err rebuilds the result', () => {
    samples.forEach((sample) =>
      expect(pipe(sample, match<number, string, Result<number, string>>({ ok, err }))).toEqual(
        sample
      )
    )
  })

  it('all is ok exactly when every result is ok, and then holds every value in order', () => {
    integers(3).forEach((n, index) => {
      const window = samples.slice(index, index + (Math.abs(n) % 4))
      const firstError = window.find(isErr)
      expect(all(window)).toEqual(
        firstError ?? ok(window.map(getOrElse<string, number>(() => Number.NaN)))
      )
    })
  })
})
