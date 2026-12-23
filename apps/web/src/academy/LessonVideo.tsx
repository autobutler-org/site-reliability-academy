import type { LessonVideo as LessonVideoData } from '../course'
import type { StorageLike } from '../progress/store'
import { useVideoPosition } from './useVideoPosition'
import { MediaVideoPlayer, type MediaVideoChapter } from './VideoPlayer'

export interface LessonVideoProps {
  readonly lessonId: string
  readonly title: string
  readonly video: LessonVideoData
  readonly storage: StorageLike | undefined
}

export function LessonVideo({ lessonId, title, video, storage }: LessonVideoProps) {
  const { position, record, forget } = useVideoPosition(lessonId, storage)
  const chapters: readonly MediaVideoChapter[] = video.chapters.map((chapter) => ({
    title: chapter.title,
    startSeconds: chapter.start,
  }))

  return (
    <MediaVideoPlayer
      title={title}
      src={video.src}
      captionsUrl={video.captions}
      chapters={chapters}
      transcript={video.transcript}
      positionSeconds={position}
      onPositionChange={record}
      onEnded={forget}
    />
  )
}
