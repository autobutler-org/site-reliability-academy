import { z } from 'zod'

import type { StorageLike } from './store'

export const VIDEO_POSITIONS_KEY = 'sra:video-positions:v1'
export const VIDEO_POSITIONS_VERSION = 1 as const

const VideoPositionsSchema = z
  .object({
    version: z.literal(VIDEO_POSITIONS_VERSION),
    positions: z.record(z.string(), z.number().nonnegative()).readonly(),
  })
  .readonly()

export type VideoPositions = z.output<typeof VideoPositionsSchema>

const NO_POSITIONS: VideoPositions = { version: VIDEO_POSITIONS_VERSION, positions: {} }

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

export function parseVideoPositions(raw: string | null): VideoPositions {
  if (!raw) return NO_POSITIONS
  const parsed = VideoPositionsSchema.safeParse(parseJson(raw))
  return parsed.success ? parsed.data : NO_POSITIONS
}

function load(storage: StorageLike | undefined): VideoPositions {
  try {
    return parseVideoPositions(storage?.getItem(VIDEO_POSITIONS_KEY) ?? null)
  } catch {
    return NO_POSITIONS
  }
}

export function readVideoPosition(storage: StorageLike | undefined, lessonId: string): number {
  const { positions } = load(storage)
  return Object.hasOwn(positions, lessonId) ? positions[lessonId] : 0
}

export function writeVideoPosition(
  storage: StorageLike | undefined,
  lessonId: string,
  seconds: number
): void {
  const others = Object.entries(load(storage).positions).filter(([id]) => id !== lessonId)
  const positions = Object.fromEntries(seconds > 0 ? [...others, [lessonId, seconds]] : others)
  try {
    storage?.setItem(
      VIDEO_POSITIONS_KEY,
      JSON.stringify({ version: VIDEO_POSITIONS_VERSION, positions })
    )
  } catch {
    // Saving can fail (quota, privacy mode); the position then lasts for this visit only.
  }
}
