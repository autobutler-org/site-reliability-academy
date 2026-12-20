import { hash01 } from '../telemetry/rng'
import type { Observed, Seeded, SeededSetup } from './types'

export const HOME = '/home/user'

export function chooser(seed: number) {
  const draw = (key: string) => hash01(`${seed}:${key}`)
  return {
    pick: <T>(key: string, options: readonly T[]): T =>
      options[Math.floor(draw(key) * options.length)],
    int: (key: string, min: number, max: number): number =>
      min + Math.floor(draw(key) * (max - min + 1)),
    shuffle: <T>(key: string, options: readonly T[]): T[] =>
      options
        .map((option, i) => ({ option, order: draw(`${key}:${i}`) }))
        .sort((a, b) => a.order - b.order)
        .map(({ option }) => option),
  }
}

export const shellSetup = (
  files: Readonly<Record<string, string>>,
  gzip: readonly string[] = []
): SeededSetup => ({ runtime: 'shell', files, gzip })

export function seededFiles(seeded: Seeded): Readonly<Record<string, string>> {
  if (seeded.setup.runtime !== 'shell') throw new Error('not a shell mission')
  return seeded.setup.files
}

export const fact = (seeded: Seeded, name: string): string => String(seeded.facts[name])

export function contentOf(observed: Observed, probe: string): string | undefined {
  const result = observed[probe]
  return result?.kind === 'file' && result.exists ? result.content : undefined
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.min(86399, Math.floor(seconds)))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
}

export function hasWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^A-Za-z0-9_-])${escaped}($|[^A-Za-z0-9_-])`).test(text)
}

export const series = (
  start: number,
  end: number,
  gap: (index: number) => number,
  index = 0
): readonly number[] =>
  start >= end ? [] : [start, ...series(start + gap(index), end, gap, index + 1)]
