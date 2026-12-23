import { useRef } from 'react'

import type { ApiError, VideoManifestEntry } from '@sra/domain/contract'

import { Markdown } from '../features/shared/Markdown'
import type { SignedPlaybackState, VideoManifestState } from '../state'
import { Badge, Button, Card, Link } from '../ui'
import styles from './VideoPlayer.module.css'

export type MediaVideoChapter = {
  readonly title: string
  readonly startSeconds: number
}

export type MediaVideoPlayerProps = {
  readonly title: string
  readonly src: string
  readonly captionsUrl: string
  readonly chapters: readonly MediaVideoChapter[]
  readonly transcript?: string
  readonly transcriptUrl?: string
  readonly positionSeconds: number
  readonly onPositionChange: (seconds: number) => void
  readonly onEnded: () => void
  readonly onError?: () => void
  readonly onBeforePlay?: () => void
}

export type VideoPlayerProps = {
  readonly title: string
  readonly brief?: string
  readonly transcript?: string
  readonly manifestStatus: VideoManifestState['status']
  readonly manifestEntry: VideoManifestEntry | null
  readonly manifestError?: ApiError | null
  readonly playback: SignedPlaybackState
  readonly positionSeconds: number
  readonly isExpired: boolean
  readonly onRequestPlayback: () => void
  readonly onRetryManifest?: () => void
  readonly onPositionChange: (seconds: number) => void
  readonly onEnded: () => void
}

const formatTimestamp = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

export function MediaVideoPlayer({
  title,
  src,
  captionsUrl,
  chapters,
  transcript,
  transcriptUrl,
  positionSeconds,
  onPositionChange,
  onEnded,
  onError,
  onBeforePlay,
}: MediaVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const current = chapters.filter((chapter) => chapter.startSeconds <= positionSeconds).pop()

  const restore = () => {
    const video = videoRef.current
    if (video && positionSeconds > 0 && !(positionSeconds >= video.duration)) {
      video.currentTime = positionSeconds
    }
  }

  const record = (seconds: number) => {
    const second = Math.max(0, Math.floor(seconds))
    if (second !== positionSeconds) onPositionChange(second)
  }

  const remember = () => {
    if (videoRef.current) record(videoRef.current.currentTime)
  }

  const seek = (seconds: number) => {
    if (!videoRef.current) return
    videoRef.current.currentTime = seconds
    record(seconds)
  }

  return (
    <div className={styles.player}>
      <video
        ref={videoRef}
        className={styles.video}
        src={src}
        aria-label={`Video: ${title}`}
        controls
        playsInline
        preload="metadata"
        crossOrigin="anonymous"
        onLoadedMetadata={restore}
        onTimeUpdate={remember}
        onSeeked={remember}
        onPause={remember}
        onEnded={onEnded}
        onError={onError}
        onPlay={onBeforePlay}
      >
        <track kind="captions" src={captionsUrl} srcLang="en" label="English" default />
      </video>

      {chapters.length > 0 && (
        <nav aria-label="Video chapters">
          <ol className={styles.chapters}>
            {chapters.map((chapter) => (
              <li
                key={chapter.startSeconds}
                className={chapter === current ? styles.current : undefined}
              >
                <Button
                  variant="secondary"
                  size="small"
                  aria-current={chapter === current ? 'true' : undefined}
                  onClick={() => seek(chapter.startSeconds)}
                >
                  <span className={styles.time}>{formatTimestamp(chapter.startSeconds)}</span>
                  {chapter.title}
                </Button>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {(transcript || transcriptUrl) && (
        <details className={styles.transcript}>
          <summary>Transcript</summary>
          <div className={styles.transcriptBody}>
            {transcript && <Markdown source={transcript} className={styles.brief} />}
            {transcriptUrl && (
              <p className={styles.transcriptLink}>
                <Link href={transcriptUrl} external>
                  Open full transcript
                </Link>
              </p>
            )}
          </div>
        </details>
      )}
    </div>
  )
}

function WrittenBriefFallback({ brief }: { readonly brief?: string }) {
  if (!brief) {
    return (
      <p className={styles.placeholder}>
        Video coming. Each lecture opens with the core idea, why it matters, and a real incident
        story. Until it is recorded, continue to the comprehension check and paired practice
        exercise.
      </p>
    )
  }

  return (
    <div className={styles.briefFallback}>
      <div className={styles.briefHeader}>
        <Badge>Written brief</Badge>
        <p className={styles.briefNote}>
          Video not published yet. Read the lecture brief below in its place.
        </p>
      </div>
      <Markdown source={brief} className={styles.brief} />
    </div>
  )
}

export function VideoPlayer({
  title,
  brief,
  transcript,
  manifestStatus,
  manifestEntry,
  manifestError,
  playback,
  positionSeconds,
  isExpired,
  onRequestPlayback,
  onRetryManifest,
  onPositionChange,
  onEnded,
}: VideoPlayerProps) {
  if (manifestStatus === 'idle' || manifestStatus === 'loading') {
    return (
      <div className={styles.player}>
        <p className={styles.statusText} role="status">
          Checking video availability…
        </p>
      </div>
    )
  }

  if (manifestStatus === 'error') {
    return (
      <div className={styles.player}>
        <Card role="alert">
          <div className={styles.statusBar}>
            <p className={styles.alertText}>
              {manifestError?.message ?? 'Could not load video availability.'}
            </p>
            {onRetryManifest && (
              <Button variant="secondary" size="small" onClick={onRetryManifest}>
                Retry video
              </Button>
            )}
          </div>
        </Card>
        <WrittenBriefFallback brief={brief} />
      </div>
    )
  }

  if (manifestEntry === null || manifestEntry.kind === 'brief') {
    return <WrittenBriefFallback brief={brief} />
  }

  const activePlayback =
    playback.status === 'ready'
      ? playback.playback
      : playback.status === 'loading' || playback.status === 'error'
        ? playback.previous
        : null

  if (activePlayback === null) {
    if (playback.status === 'error') {
      return (
        <div className={styles.player}>
          <Card role="alert">
            <div className={styles.statusBar}>
              <p className={styles.alertText}>{playback.error.message}</p>
              <Button variant="secondary" size="small" onClick={onRequestPlayback}>
                Retry video
              </Button>
            </div>
          </Card>
          <WrittenBriefFallback brief={brief} />
        </div>
      )
    }

    return (
      <div className={styles.player}>
        <p className={styles.statusText} role="status">
          Preparing signed video playback…
        </p>
      </div>
    )
  }

  const chapters: readonly MediaVideoChapter[] = manifestEntry.chapters.map((chapter) => ({
    title: chapter.title,
    startSeconds: Math.floor(chapter.startMs / 1_000),
  }))

  return (
    <div className={styles.player}>
      {playback.status === 'loading' && (
        <p className={styles.statusText} role="status">
          Refreshing signed playback link…
        </p>
      )}

      {playback.status === 'error' && (
        <Card role="alert">
          <div className={styles.statusBar}>
            <p className={styles.alertText}>{playback.error.message}</p>
            <Button variant="secondary" size="small" onClick={onRequestPlayback}>
              Refresh playback link
            </Button>
          </div>
        </Card>
      )}

      {playback.status === 'ready' && isExpired && (
        <Card role="status">
          <div className={styles.statusBar}>
            <p className={styles.statusText}>
              Playback link expired. Refreshing your signed stream…
            </p>
            <Button variant="secondary" size="small" onClick={onRequestPlayback}>
              Refresh playback link
            </Button>
          </div>
        </Card>
      )}

      <MediaVideoPlayer
        title={title}
        src={activePlayback.url}
        captionsUrl={manifestEntry.captionsUrl}
        chapters={chapters}
        transcript={transcript ?? brief}
        transcriptUrl={manifestEntry.transcriptUrl}
        positionSeconds={positionSeconds}
        onPositionChange={onPositionChange}
        onEnded={onEnded}
        onError={onRequestPlayback}
        onBeforePlay={isExpired ? onRequestPlayback : undefined}
      />
    </div>
  )
}
