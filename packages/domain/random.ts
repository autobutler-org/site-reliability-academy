import type { ExerciseId, Seed } from './ids'

export type NonEmpty<T> = readonly [T, ...(readonly T[])]

export type VariantPool<V> = {
  readonly exerciseId: ExerciseId
  readonly variants: NonEmpty<V>
}

const FNV_OFFSET_BASIS = 0x811c9dc5
const FNV_PRIME = 0x01000193
const MULBERRY_INCREMENT = 0x6d2b79f5
const UINT32_RANGE = 4294967296

// `as` because `>>> 0` always yields a uint32, which is all the Seed brand promises
const toSeed = (n: number): Seed => (n >>> 0) as Seed

const mix = (state: number): number => {
  const a = Math.imul(state ^ (state >>> 15), state | 1)
  const b = a ^ (a + Math.imul(a ^ (a >>> 7), a | 61))
  return (b ^ (b >>> 14)) >>> 0
}

export const next = (seed: Seed): readonly [number, Seed] => {
  const state = toSeed(seed + MULBERRY_INCREMENT)
  return [mix(state) / UINT32_RANGE, state]
}

export const seedFromKey = (key: string, basis: number = FNV_OFFSET_BASIS): Seed =>
  toSeed(
    Array.from({ length: key.length }, (_, index) => key.charCodeAt(index)).reduce(
      (hash, code) => Math.imul(hash ^ code, FNV_PRIME),
      basis
    )
  )

export const hash01 = (key: string): number => next(seedFromKey(key))[0]

export const variantFor = <V>(seed: Seed, { exerciseId, variants }: VariantPool<V>): V => {
  const [first, ...rest] = variants
  const [roll] = next(seedFromKey(exerciseId, seed))
  return rest[Math.floor(roll * variants.length) - 1] ?? first
}
