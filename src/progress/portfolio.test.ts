import { describe, expect, it } from 'vitest'

import { COURSE } from '../course'
import { emptyProgress, setKeep } from './progress'
import { buildPortfolio, portfolioMarkdown } from './portfolio'

describe('portfolio', () => {
  it('includes empty slots and exports stable Markdown', () => {
    const entries = buildPortfolio(COURSE, emptyProgress())
    expect(entries.length).toBeGreaterThan(0)
    expect(entries.every((entry) => !entry.recorded)).toBe(true)
    expect(portfolioMarkdown(entries.slice(0, 1), '2026-12-21')).toContain(
      'Artifact is made outside the site'
    )
  })

  it('includes a saved SLO Keep', () => {
    const lesson = COURSE.tracks
      .flatMap((track) =>
        track.phases.flatMap((phase) => phase.units.flatMap((unit) => unit.lessons))
      )
      .find((candidate) => candidate.keep)
    expect(lesson).toBeDefined()
    if (!lesson) return
    const progress = setKeep(
      emptyProgress(),
      lesson.id,
      {
        kind: 'slo',
        sli: 'availability',
        target: 0.999,
        windowDays: 30,
        chosenAt: '2026-01-01T00:00:00.000Z',
      },
      new Date('2026-01-01T00:00:00.000Z')
    )
    const entry = buildPortfolio(COURSE, progress).find(
      (candidate) => candidate.lesson.id === lesson.id
    )
    expect(entry?.kind).toBe('slo')
    expect(portfolioMarkdown(entry ? [entry] : [], '2026-12-21')).toContain('availability')
  })
})
