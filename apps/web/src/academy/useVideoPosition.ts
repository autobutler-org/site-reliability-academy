import { useState } from 'react'

import type { StorageLike } from '../progress/store'
import { readVideoPosition, writeVideoPosition } from '../progress/videoPosition'

export interface VideoPosition {
  readonly position: number
  readonly record: (seconds: number) => void
  readonly forget: () => void
}

export function useVideoPosition(
  lessonId: string,
  storage: StorageLike | undefined
): VideoPosition {
  const [position, setPosition] = useState(() => readVideoPosition(storage, lessonId))

  const record = (seconds: number) => {
    const second = Math.max(0, Math.floor(seconds))
    if (second === position) return
    setPosition(second)
    writeVideoPosition(storage, lessonId, second)
  }

  return {
    position,
    record,
    forget: () => writeVideoPosition(storage, lessonId, 0),
  }
}
