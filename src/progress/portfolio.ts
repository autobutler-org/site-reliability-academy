import type { Course, Lesson, TrackId } from '../course'
import {
  lessonStatus,
  statusLabel,
  type LessonStatus,
  type Progress,
  type SloKeep,
} from './progress'

type Context = {
  readonly trackId: TrackId
  readonly trackTitle: string
  readonly phaseTitle: string
  readonly unitTitle: string
  readonly lesson: Lesson
  readonly status: LessonStatus
  readonly completedAt?: string
}

export type PortfolioEntry =
  | (Context & { readonly kind: 'slo'; readonly recorded: true; readonly keep: SloKeep })
  | (Context & { readonly kind: 'external'; readonly recorded: false })
  | (Context & {
      readonly kind: 'placed-out'
      readonly recorded: false
      readonly placedOutAt: string
    })

export const PLACED_OUT_REASON =
  'Empty. This week was placed out of by passing its placement check, so nothing was made here to keep.'

export function buildPortfolio(course: Course, progress: Progress): PortfolioEntry[] {
  return course.tracks.flatMap((track) =>
    track.phases.flatMap((phase) =>
      phase.units.flatMap((unit) =>
        unit.lessons.flatMap((lesson): readonly PortfolioEntry[] => {
          const record = progress.lessons[lesson.id]
          const status = lessonStatus(progress, lesson.id)
          const placedOutAt = status === 'placed-out' ? record?.placedOutAt : undefined
          if (!lesson.keep && !placedOutAt) return []
          const saved = record?.keep
          const context: Context = {
            trackId: track.id,
            trackTitle: track.title,
            phaseTitle: phase.title,
            unitTitle: unit.title,
            lesson,
            status,
            ...(record?.completedAt ? { completedAt: record.completedAt } : {}),
          }
          if (saved) return [{ ...context, kind: 'slo', recorded: true, keep: saved }]
          if (placedOutAt) return [{ ...context, kind: 'placed-out', recorded: false, placedOutAt }]
          return [{ ...context, kind: 'external', recorded: false }]
        })
      )
    )
  )
}

function portfolioDetails(entry: PortfolioEntry): string {
  switch (entry.kind) {
    case 'slo':
      return `**SLI:** ${entry.keep.sli}\n\n**Target:** ${entry.keep.target}\n\n**Window:** ${entry.keep.windowDays} days\n\n**Chosen:** ${entry.keep.chosenAt}`
    case 'placed-out':
      return `**Status:** ${statusLabel(entry.status)} (${entry.placedOutAt})\n\n${PLACED_OUT_REASON}`
    case 'external':
      return `**Status:** ${statusLabel(entry.status)}${entry.completedAt ? ` (completed ${entry.completedAt})` : ''}\n\nArtifact is made outside the site; its score is not saved yet.`
    default:
      return entry satisfies never
  }
}

export function portfolioMarkdown(entries: readonly PortfolioEntry[], date: string): string {
  const body = entries.map((entry) => {
    const heading = entry.lesson.keep?.title ?? entry.lesson.title
    const details = portfolioDetails(entry)
    return `## ${heading}\n\n**Track:** ${entry.trackTitle} / ${entry.phaseTitle} / ${entry.unitTitle}\n\n**Lesson:** ${entry.lesson.title}\n\n${entry.lesson.keep?.description ?? ''}\n\n${details}`
  })
  return `# Learning portfolio\n\nExported ${date}\n\n${body.join('\n\n')}\n`
}
