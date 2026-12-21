import { describe, expect, expectTypeOf, it } from 'vitest'

import { functions, integers, options, results } from './__fixtures__/samples'
import { pipe } from './fn'
import {
  all,
  flatMap,
  fromNullable,
  fromResult,
  getOrElse,
  isNone,
  isSome,
  map,
  match,
  none,
  some,
  toResult,
  type Option,
} from './option'
import { err, isOk, ok } from './result'

const identity = <T>(value: T): T => value

const halve = (n: number): Option<number> => (n % 2 === 0 ? some(n / 2) : none)

const positive = (n: number): Option<number> => (n > 0 ? some(n) : none)

describe('Option', () => {
  it('builds plain tagged data', () => {
    expect(some(1)).toEqual({ kind: 'some', value: 1 })
    expect(none).toEqual({ kind: 'none' })
  })

  it('narrows with isSome and isNone', () => {
    const option: Option<number> = halve(4)
    expect(isSome(option)).toBe(true)
    expect(isNone(option)).toBe(false)
    expect(isSome(halve(3))).toBe(false)
    expect(isNone(halve(3))).toBe(true)
    if (isSome(option)) expectTypeOf(option.value).toEqualTypeOf<number>()
  })

  it('turns null and undefined into none and keeps every other value', () => {
    expect(fromNullable(null)).toEqual(none)
    expect(fromNullable(undefined)).toEqual(none)
    expect(fromNullable(0)).toEqual(some(0))
    expect(fromNullable('')).toEqual(some(''))
    expect(fromNullable(false)).toEqual(some(false))
    expectTypeOf(fromNullable<string>(null)).toEqualTypeOf<Option<string>>()
  })

  it('maps a value and leaves none alone', () => {
    expect(pipe(halve(4), map(String))).toEqual(some('2'))
    expect(pipe(halve(3), map(String))).toEqual(none)
  })

  it('chains a step that can come up empty', () => {
    expect(pipe(halve(8), flatMap(halve))).toEqual(some(2))
    expect(pipe(halve(6), flatMap(halve))).toEqual(none)
    expect(pipe(halve(3), flatMap(positive))).toEqual(none)
  })

  it('folds both cases with match', () => {
    const describeOption = match({
      some: (value: number) => `got ${value}`,
      none: () => 'nothing',
    })
    expect(describeOption(halve(4))).toBe('got 2')
    expect(describeOption(halve(3))).toBe('nothing')
  })

  it('falls back from none with getOrElse', () => {
    expect(
      pipe(
        halve(4),
        getOrElse(() => -1)
      )
    ).toBe(2)
    expect(
      pipe(
        halve(3),
        getOrElse(() => -1)
      )
    ).toBe(-1)
  })

  it('combines a list into one option, keeping order', () => {
    expect(all([halve(2), halve(4), halve(6)])).toEqual(some([1, 2, 3]))
    expect(all([halve(2), halve(3), halve(4)])).toEqual(none)
    expect(all([halve(3), halve(4)])).toEqual(none)
    expect(all([])).toEqual(some([]))
  })

  it('converts to a Result, naming the error for none', () => {
    const orMissing = toResult(() => 'missing')
    expect(orMissing(halve(4))).toEqual(ok(2))
    expect(orMissing(halve(3))).toEqual(err('missing'))
  })

  it('converts from a Result, dropping the error', () => {
    expect(fromResult(ok(2))).toEqual(some(2))
    expect(fromResult(err('missing'))).toEqual(none)
  })
})

describe('Option laws, over many inputs', () => {
  const samples = options(1)
  const steps = [halve, positive, (n: number) => some(n + 1), () => none] as const

  it('has enough of both cases to mean something', () => {
    expect(samples.filter(isSome).length).toBeGreaterThan(50)
    expect(samples.filter(isNone).length).toBeGreaterThan(50)
  })

  it('map with the identity function changes nothing', () => {
    samples.forEach((sample) => expect(pipe(sample, map(identity))).toEqual(sample))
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

  it('flatMap on some(x) is the function applied to x', () => {
    integers(2).forEach((n) =>
      steps.forEach((f) => expect(pipe(some(n), flatMap(f))).toEqual(f(n)))
    )
  })

  it('flatMap with some changes nothing', () => {
    samples.forEach((sample) => expect(pipe(sample, flatMap(some))).toEqual(sample))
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

  it('fromNullable undoes getOrElse with null', () => {
    samples.forEach((sample) =>
      expect(
        fromNullable(
          pipe(
            sample,
            getOrElse<number | null>(() => null)
          )
        )
      ).toEqual(sample)
    )
  })

  it('all is some exactly when every option is some, and then holds every value in order', () => {
    integers(3).forEach((n, index) => {
      const window = samples.slice(index, index + (Math.abs(n) % 4))
      expect(all(window)).toEqual(
        window.every(isSome) ? some(window.map((option) => option.value)) : none
      )
    })
  })

  it('a Result survives the trip through Option when its error is put back', () => {
    results(4).forEach((result) =>
      expect(
        pipe(
          fromResult(result),
          toResult(() => 'lost')
        )
      ).toEqual(isOk(result) ? result : err('lost'))
    )
  })

  it('an Option survives the trip through Result', () => {
    samples.forEach((sample) =>
      expect(
        fromResult(
          pipe(
            sample,
            toResult(() => 'lost')
          )
        )
      ).toEqual(sample)
    )
  })
})
