export interface VideoChapter {
  readonly title: string
  readonly start: number
}

export interface LessonVideo {
  readonly src: string
  readonly captions: string
  readonly transcript: string
  readonly duration: number
  readonly chapters: readonly VideoChapter[]
}

export type VideoManifest = Readonly<Record<string, LessonVideo>>

export const VIDEOS: VideoManifest = {}

export function findVideo(manifest: VideoManifest, lessonId: string): LessonVideo | undefined {
  return Object.hasOwn(manifest, lessonId) ? manifest[lessonId] : undefined
}
