import { useRef, useState, type RefObject } from 'react'

import type { StorageLike } from '../progress/store'
import { readVideoPosition, writeVideoPosition } from '../progress/videoPosition'

export interface VideoPosition {
  readonly videoRef: RefObject<HTMLVideoElement | null>
  readonly position: number
  readonly restore: () => void
  readonly remember: () => void
  readonly forget: () => void
  readonly seek: (seconds: number) => void
}

export function useVideoPosition(
  lessonId: string,
  storage: StorageLike | undefined
): VideoPosition {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [position, setPosition] = useState(() => readVideoPosition(storage, lessonId))

  const record = (seconds: number) => {
    const second = Math.floor(seconds)
    if (second === position) return
    setPosition(second)
    writeVideoPosition(storage, lessonId, second)
  }

  return {
    videoRef,
    position,
    restore: () => {
      const video = videoRef.current
      if (video && position > 0 && !(position >= video.duration)) video.currentTime = position
    },
    remember: () => {
      if (videoRef.current) record(videoRef.current.currentTime)
    },
    forget: () => writeVideoPosition(storage, lessonId, 0),
    seek: (seconds) => {
      if (!videoRef.current) return
      videoRef.current.currentTime = seconds
      record(seconds)
    },
  }
}
