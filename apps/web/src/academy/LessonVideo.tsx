import type { LessonVideo as LessonVideoData } from '../course'
import { Markdown } from '../features/shared/Markdown'
import type { StorageLike } from '../progress/store'
import { Button } from '../ui'
import styles from './LessonVideo.module.css'
import { useVideoPosition } from './useVideoPosition'

export interface LessonVideoProps {
  readonly lessonId: string
  readonly title: string
  readonly video: LessonVideoData
  readonly storage: StorageLike | undefined
}

const timestamp = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

export function LessonVideo({ lessonId, title, video, storage }: LessonVideoProps) {
  const { videoRef, position, restore, remember, forget, seek } = useVideoPosition(
    lessonId,
    storage
  )
  const current = video.chapters.filter((chapter) => chapter.start <= position).pop()

  return (
    <div className={styles.player}>
      <video
        ref={videoRef}
        className={styles.video}
        src={video.src}
        aria-label={`Video: ${title}`}
        controls
        playsInline
        preload="metadata"
        crossOrigin="anonymous"
        onLoadedMetadata={restore}
        onTimeUpdate={remember}
        onSeeked={remember}
        onPause={remember}
        onEnded={forget}
      >
        <track kind="captions" src={video.captions} srcLang="en" label="English" default />
      </video>

      {video.chapters.length > 0 && (
        <nav aria-label="Video chapters">
          <ol className={styles.chapters}>
            {video.chapters.map((chapter) => (
              <li key={chapter.start} className={chapter === current ? styles.current : undefined}>
                <Button
                  variant="secondary"
                  size="small"
                  aria-current={chapter === current ? 'true' : undefined}
                  onClick={() => seek(chapter.start)}
                >
                  <span className={styles.time}>{timestamp(chapter.start)}</span>
                  {chapter.title}
                </Button>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <details className={styles.transcript}>
        <summary>Transcript</summary>
        <Markdown source={video.transcript} className={styles.brief} />
      </details>
    </div>
  )
}
