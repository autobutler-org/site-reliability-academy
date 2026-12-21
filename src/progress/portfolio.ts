import type { Course, Lesson, TrackId } from '../course'
import { lessonStatus, type LessonStatus, type Progress, type SloKeep } from './progress'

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

export function buildPortfolio(course: Course, progress: Progress): PortfolioEntry[] {
  return course.tracks.flatMap((track) =>
    track.phases.flatMap((phase) =>
      phase.units.flatMap((unit) =>
        unit.lessons.flatMap((lesson): readonly PortfolioEntry[] => {
          if (!lesson.keep) return []
          const saved = progress.lessons[lesson.id]?.keep
          const record = progress.lessons[lesson.id]
          const context: Context = {
            trackId: track.id,
            trackTitle: track.title,
            phaseTitle: phase.title,
            unitTitle: unit.title,
            lesson,
            status: lessonStatus(progress, lesson.id),
            ...(record?.completedAt ? { completedAt: record.completedAt } : {}),
          }
          return saved
            ? [{ ...context, kind: 'slo' as const, recorded: true as const, keep: saved }]
            : [{ ...context, kind: 'external' as const, recorded: false as const }]
        })
      )
    )
  )
}

export function portfolioMarkdown(entries: readonly PortfolioEntry[], date: string): string {
  const body = entries.map((entry) => {
    const heading = entry.lesson.keep?.title ?? entry.lesson.title
    const details =
      entry.kind === 'slo'
        ? `**SLI:** ${entry.keep.sli}\n\n**Target:** ${entry.keep.target}\n\n**Window:** ${entry.keep.windowDays} days\n\n**Chosen:** ${entry.keep.chosenAt}`
        : `**Status:** ${entry.status}${entry.completedAt ? ` (completed ${entry.completedAt})` : ''}\n\nArtifact is made outside the site; its score is not saved yet.`
    return `## ${heading}\n\n**Track:** ${entry.trackTitle} / ${entry.phaseTitle} / ${entry.unitTitle}\n\n**Lesson:** ${entry.lesson.title}\n\n${entry.lesson.keep?.description ?? ''}\n\n${details}`
  })
  return `# Learning portfolio\n\nExported ${date}\n\n${body.join('\n\n')}\n`
}
