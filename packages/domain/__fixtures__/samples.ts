import { none, some, type Option } from '../option'
import { err, ok, type Result } from '../result'

const SAMPLE_COUNT = 200

const scramble = (n: number): number => {
  const a = Math.imul(n ^ (n >>> 15), n | 1)
  const b = a ^ (a + Math.imul(a ^ (a >>> 7), a | 61))
  return (b ^ (b >>> 14)) >>> 0
}

const sampleAt = (seed: number, index: number): number =>
  (scramble(seed + Math.imul(index + 1, 0x6d2b79f5)) % 2001) - 1000

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789-_./: '

export const integers = (seed: number): readonly number[] =>
  Array.from({ length: SAMPLE_COUNT }, (_, index) => sampleAt(seed, index))

export const uint32s = (seed: number): readonly number[] =>
  Array.from({ length: SAMPLE_COUNT }, (_, index) =>
    scramble(seed + Math.imul(index + 1, 0x6d2b79f5))
  )

export const strings = (seed: number): readonly string[] =>
  Array.from({ length: SAMPLE_COUNT }, (_, index) => {
    const length = 1 + (scramble(seed + Math.imul(index + 1, 0x9e3779b1)) % 16)
    return Array.from({ length }, (_, charIndex) => {
      const code = scramble(seed + Math.imul(index + 1, 0x85ebca6b) + Math.imul(charIndex + 1, 31))
      return ALPHABET[code % ALPHABET.length] ?? 'a'
    }).join('')
  })

export const shuffle = <T>(seed: number, items: readonly T[]): readonly T[] =>
  items
    .map((item, index) => ({
      item,
      key: scramble(seed + Math.imul(index + 1, 0x27d4eb2d)),
    }))
    .sort((left, right) => left.key - right.key)
    .map(({ item }) => item)

export const results = (seed: number): readonly Result<number, string>[] =>
  integers(seed).map((n, index) =>
    sampleAt(seed + 1, index) % 3 === 0 ? err(`error ${n}`) : ok(n)
  )

export const options = (seed: number): readonly Option<number>[] =>
  integers(seed).map((n, index) => (sampleAt(seed + 1, index) % 3 === 0 ? none : some(n)))

export const functions: readonly ((n: number) => number)[] = integers(7)
  .slice(0, 10)
  .map((k) => (n: number) => n * k + (k % 13))
