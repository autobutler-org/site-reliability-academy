import { describe, expect, it } from 'vitest'

import { exerciseId, seed } from './__fixtures__/sampleCourse'
import { strings, uint32s } from './__fixtures__/samples'
import { parseSeed, type Seed } from './ids'
import { hash01, next, seedFromKey, variantFor, type NonEmpty, type VariantPool } from './random'
import { isOk } from './result'

const SEED_COUNT = 4000

const seeds: readonly Seed[] = Array.from({ length: SEED_COUNT }, (_, index) => seed(index))

const sequence = (start: Seed, length: number): readonly number[] =>
  Array.from({ length }).reduce<{ readonly values: readonly number[]; readonly seed: Seed }>(
    (drawn) => {
      const [value, following] = next(drawn.seed)
      return { values: [...drawn.values, value], seed: following }
    },
    { values: [], seed: start }
  ).values

const countBy = <T>(items: readonly T[], wanted: T): number =>
  items.filter((item) => item === wanted).length

const faults: NonEmpty<string> = ['dns', 'disk-full', 'bad-deploy', 'expired-cert']

const pool = (slug: string): VariantPool<string> => ({
  exerciseId: exerciseId(`outage-${slug}`),
  variants: faults,
})

describe('next', () => {
  it('gives the same value and the same next seed for the same seed', () => {
    expect(next(seed(42))).toEqual(next(seed(42)))
    expect(next(seed(42))).not.toEqual(next(seed(43)))
  })

  it('gives the same sequence for the same seed', () => {
    expect(sequence(seed(7), 500)).toEqual(sequence(seed(7), 500))
    expect(sequence(seed(7), 500)).not.toEqual(sequence(seed(8), 500))
  })

  it('threads the seed, so each draw differs from the last', () => {
    expect(new Set(sequence(seed(7), 500)).size).toBe(500)
  })

  it('pins the sequence, so this site and graupel-api can be checked against each other', () => {
    expect(sequence(seed(0), 3)).toEqual([
      0.26642920868471265, 0.0003297457005828619, 0.2232720274478197,
    ])
  })

  it('returns a value in [0, 1) and a seed that is still a uint32', () => {
    const draws = [0, 1, 0x7fffffff, 0x92d4860b, 0xffffffff].map((raw) => next(seed(raw)))
    expect(draws.every(([value]) => value >= 0 && value < 1)).toBe(true)
    expect(draws.every(([, following]) => isOk(parseSeed(following)))).toBe(true)
  })

  it('spreads its values evenly across [0, 1)', () => {
    const buckets = sequence(seed(2026), 10_000).map((value) => Math.floor(value * 10))
    const counts = Array.from({ length: 10 }, (_, bucket) => countBy(buckets, bucket))
    expect(Math.min(...counts)).toBeGreaterThan(900)
    expect(Math.max(...counts)).toBeLessThan(1100)
  })
})

describe('seedFromKey and hash01', () => {
  it('gives the same seed for the same key and a uint32 for any key', () => {
    expect(seedFromKey('outage-1')).toBe(seedFromKey('outage-1'))
    expect(seedFromKey('outage-1')).not.toBe(seedFromKey('outage-2'))
    expect(seedFromKey('outage-1', 1)).not.toBe(seedFromKey('outage-1', 2))
    expect(isOk(parseSeed(seedFromKey('naïve ☃ 𝄞')))).toBe(true)
  })

  it('matches the values hash01 in packages/engine gives for the same keys', () => {
    expect(hash01('')).toBe(0.6112444521859288)
    expect(hash01('a')).toBe(0.621685681398958)
    expect(hash01('42:api:logLevel:7')).toBe(0.38137130392715335)
    expect(hash01('graupel:outage:0')).toBe(0.4449114690069109)
    expect(hash01('naïve ☃ 𝄞')).toBe(0.6492174468003213)
  })
})

describe('variantFor', () => {
  it('gives the same variant for the same seed and exercise', () => {
    expect(seeds.map((s) => variantFor(s, pool('1')))).toEqual(
      seeds.map((s) => variantFor(s, pool('1')))
    )
  })

  it('always picks a variant from the pool', () => {
    expect(seeds.every((s) => faults.includes(variantFor(s, pool('1'))))).toBe(true)
  })

  it('spreads the variants roughly evenly across many seeds', () => {
    const picked = seeds.map((s) => variantFor(s, pool('1')))
    const counts = faults.map((fault) => countBy(picked, fault))
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(SEED_COUNT)
    expect(Math.min(...counts)).toBeGreaterThan(900)
    expect(Math.max(...counts)).toBeLessThan(1100)
  })

  it('picks independently for each exercise, so one seed is not one fault everywhere', () => {
    const agreeing = seeds.filter((s) => variantFor(s, pool('1')) === variantFor(s, pool('2')))
    expect(agreeing.length).toBeGreaterThan(SEED_COUNT / 4 - 150)
    expect(agreeing.length).toBeLessThan(SEED_COUNT / 4 + 150)
  })

  it('returns the only variant of a pool of one', () => {
    const only: VariantPool<string> = { exerciseId: exerciseId('outage-1'), variants: ['dns'] }
    expect(seeds.every((s) => variantFor(s, only) === 'dns')).toBe(true)
  })
})

describe('random laws, over many inputs', () => {
  const generatedSeeds: readonly Seed[] = uint32s(31).map(seed)
  const generatedKeys: readonly string[] = ['', ...strings(32)]
  const bases: readonly number[] = uint32s(33)

  it('next is deterministic, stays in [0, 1), returns a valid uint32 seed, and always advances', () => {
    generatedSeeds.forEach((current) => {
      const first = next(current)
      expect(next(current)).toEqual(first)
      const [value, following] = first
      expect(Number.isFinite(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
      expect(isOk(parseSeed(following))).toBe(true)
      expect(following).not.toBe(current)
    })
  })

  it('seedFromKey and hash01 are deterministic and stay in range for every generated key and basis', () => {
    generatedKeys.forEach((key, index) => {
      const basis = bases[index % bases.length] ?? 0
      const derived = seedFromKey(key, basis)
      expect(seedFromKey(key, basis)).toBe(derived)
      expect(isOk(parseSeed(derived))).toBe(true)

      const unit = hash01(key)
      expect(hash01(key)).toBe(unit)
      expect(unit).toBe(next(seedFromKey(key))[0])
      expect(Number.isFinite(unit)).toBe(true)
      expect(unit).toBeGreaterThanOrEqual(0)
      expect(unit).toBeLessThan(1)
    })
  })

  it('variantFor always selects a member of pools of any non-empty size deterministically', () => {
    generatedSeeds.forEach((current, index) => {
      const size = 1 + (index % 8)
      const first = `variant-${index}-0`
      const rest = Array.from({ length: size - 1 }, (_, offset) => `variant-${index}-${offset + 1}`)
      const variants: NonEmpty<string> = [first, ...rest]
      const target: VariantPool<string> = {
        exerciseId: exerciseId(`exercise-${index}`),
        variants,
      }
      const chosen = variantFor(current, target)
      expect(variantFor(current, target)).toBe(chosen)
      expect(variants).toContain(chosen)
    })
  })
})
