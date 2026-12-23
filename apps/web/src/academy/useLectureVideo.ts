import { useEffect, useRef } from 'react'

import type { LectureId, VideoManifestEntry } from '@sra/domain/contract'

import type { AppDispatch, SignedPlaybackState, VideoManifestState } from '../state'

export type UseLectureVideoOptions = {
  readonly lectureId: LectureId
  readonly manifestStatus: VideoManifestState['status']
  readonly manifestEntry: VideoManifestEntry | null
  readonly playback: SignedPlaybackState
  readonly isExpired: boolean
  readonly dispatch: AppDispatch
}

export function useLectureVideo({
  lectureId,
  manifestStatus,
  manifestEntry,
  playback,
  isExpired,
  dispatch,
}: UseLectureVideoOptions): void {
  const refreshedExpiredUrlRef = useRef<string | null>(null)

  useEffect(() => {
    if (manifestStatus === 'idle') {
      dispatch({ type: 'video_manifest_requested' })
    }
  }, [manifestStatus, dispatch])

  useEffect(() => {
    if (manifestStatus !== 'ready' || manifestEntry?.kind !== 'video') return
    if (playback.status === 'idle') {
      dispatch({ type: 'lecture_playback_requested', lectureId })
      return
    }
    if (
      playback.status === 'ready' &&
      isExpired &&
      refreshedExpiredUrlRef.current !== playback.playback.url
    ) {
      refreshedExpiredUrlRef.current = playback.playback.url
      dispatch({ type: 'lecture_playback_requested', lectureId })
    }
  }, [lectureId, manifestStatus, manifestEntry, playback, isExpired, dispatch])
}
