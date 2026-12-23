import type { Lesson, LessonVideo as LessonVideoData } from '../course'
import { Markdown } from '../features/shared/Markdown'
import type { StorageLike } from '../progress/store'
import { LessonVideo } from './LessonVideo'
import styles from './Watch.module.css'

export interface WatchProps {
  readonly lesson: Lesson
  readonly video: LessonVideoData | undefined
  readonly storage: StorageLike | undefined
}

export function Watch({ lesson, video, storage }: WatchProps) {
  if (video) {
    return (
      <LessonVideo
        key={lesson.id}
        lessonId={lesson.id}
        title={lesson.title}
        video={video}
        storage={storage}
      />
    )
  }
  if (lesson.brief) return <Markdown source={lesson.brief} className={styles.brief} />
  return (
    <p className={styles.placeholder}>
      Video coming. Each lesson opens with about ten minutes on the idea, why it matters and one
      real story. Until it's recorded, go straight to Do.
    </p>
  )
}
