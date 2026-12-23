import { describe, expect, it } from 'vitest'

import { PROGRESS_KEY } from './progress'
import type { StorageLike } from './store'
import {
  parseVideoPositions,
  readVideoPosition,
  VIDEO_POSITIONS_KEY,
  writeVideoPosition,
} from './videoPosition'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  readonly data: Map<string, string>
} {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const brokenStorage: StorageLike = {
  getItem: () => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('blocked')
  },
  removeItem: () => {},
}

describe('remembered video positions', () => {
  it('reads back what was written, one position per lesson', () => {
    const storage = memoryStorage()
    writeVideoPosition(storage, 'inkwell-boxes', 130)
    writeVideoPosition(storage, 'inkwell-nines', 12)
    writeVideoPosition(storage, 'inkwell-boxes', 140)
    expect(readVideoPosition(storage, 'inkwell-boxes')).toBe(140)
    expect(readVideoPosition(storage, 'inkwell-nines')).toBe(12)
    expect(readVideoPosition(storage, 'never-watched')).toBe(0)
    expect(readVideoPosition(storage, 'toString')).toBe(0)
  })

  it('forgets a position written as zero', () => {
    const storage = memoryStorage()
    writeVideoPosition(storage, 'inkwell-boxes', 130)
    writeVideoPosition(storage, 'inkwell-boxes', 0)
    expect(readVideoPosition(storage, 'inkwell-boxes')).toBe(0)
    expect(JSON.parse(storage.data.get(VIDEO_POSITIONS_KEY)!)).toEqual({
      version: 1,
      positions: {},
    })
  })

  it('uses its own key and leaves course progress alone', () => {
    const storage = memoryStorage({ [PROGRESS_KEY]: 'untouched' })
    writeVideoPosition(storage, 'inkwell-boxes', 130)
    expect(VIDEO_POSITIONS_KEY).toBe('sra:video-positions:v1')
    expect(storage.data.get(PROGRESS_KEY)).toBe('untouched')
  })

  it.each([
    ['nothing', null],
    ['text that is not JSON', '{'],
    ['another version', JSON.stringify({ version: 2, positions: { 'inkwell-boxes': 130 } })],
    ['a position that is not a number', JSON.stringify({ version: 1, positions: { a: '130' } })],
    ['a negative position', JSON.stringify({ version: 1, positions: { a: -5 } })],
  ])('reads %s as no remembered positions', (_, raw) => {
    expect(parseVideoPositions(raw)).toEqual({ version: 1, positions: {} })
  })

  it('works without storage, and with storage that throws', () => {
    writeVideoPosition(undefined, 'inkwell-boxes', 130)
    expect(readVideoPosition(undefined, 'inkwell-boxes')).toBe(0)
    writeVideoPosition(brokenStorage, 'inkwell-boxes', 130)
    expect(readVideoPosition(brokenStorage, 'inkwell-boxes')).toBe(0)
  })
})
