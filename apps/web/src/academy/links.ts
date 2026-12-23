import type { ExerciseId, LectureId } from '@sra/domain/ids'

import { COURSE, findLesson, findTrack, lessonsOf, type TrackId, type Unit } from '../course'
import { firstIncomplete, type Progress } from '../progress/progress'

/** Hash route for an exercise in the acts-and-modules curriculum. */
export function exerciseHref(exerciseId: ExerciseId): string {
  return `/exercise/${exerciseId}`
}

/** Hash route for a lecture in the acts-and-modules curriculum. */
export function lectureHref(lectureId: LectureId): string {
  return `/lecture/${lectureId}`
}

/** Hash route for a lesson, carrying the track it was opened from (a lesson can be in both). */
export function lessonHref(lessonId: string, trackId?: TrackId): string {
  return trackId ? `/lesson/${lessonId}?track=${trackId}` : `/lesson/${lessonId}`
}

export function unitLabel(unit: Unit): string {
  if (unit.kind === 'capstone') return 'Capstone'
  return `${unit.kind === 'week' ? 'Week' : 'Module'} ${unit.number}`
}

export const PLACEMENT_TERMS =
  'Passing marks the week done; your portfolio entry for it stays empty.'

export function placementHref(unitId: string, trackId: TrackId): string {
  return `/placement/${unitId}?track=${trackId}`
}

/**
 * URL of the game page for a lesson. A real page load, not a hash route: the game is its own
 * entry (`play.html`) with its own router and save.
 */
export function playHref(lessonId: string, trackId?: TrackId): string {
  const params = new URLSearchParams({ lesson: lessonId })
  if (trackId) params.set('track', trackId)
  return `${import.meta.env.BASE_URL}play.html?${params}`
}

/** The academy's lesson page, as a full URL, for linking back from the game page. */
export function academyLessonUrl(lessonId: string, trackId?: string | null): string {
  const query = trackId ? `?track=${encodeURIComponent(trackId)}` : ''
  return `${import.meta.env.BASE_URL}#/lesson/${encodeURIComponent(lessonId)}${query}`
}

export const TIER_LABELS = { browser: 'Browser', local: 'Local', cloud: 'Cloud' } as const

/** Where "Continue" goes: the last lesson opened, else the first unfinished one in the last track. */
export function continueHref(progress: Progress): string | undefined {
  const track = findTrack(COURSE, progress.lastTrack ?? 'practitioner')
  if (progress.lastLesson && findLesson(COURSE, progress.lastLesson)) {
    return lessonHref(progress.lastLesson, track?.id)
  }
  if (!track || !progress.lastTrack) return undefined
  const next = firstIncomplete(progress, lessonsOf(track))
  return next ? lessonHref(next.id, track.id) : undefined
}
