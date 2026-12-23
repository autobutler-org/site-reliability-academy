import { describe, expect, it } from 'vitest'

import { COURSE } from '../course'
import { emptyProgress, placeOut, setComplete, setKeep } from './progress'
import { buildPortfolio, PLACED_OUT_REASON, portfolioMarkdown } from './portfolio'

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

  describe('a placed-out week (#33)', () => {
    const NOW = new Date('2026-12-22T09:00:00.000Z')
    const entryFor = (progress: ReturnType<typeof emptyProgress>, lessonId: string) =>
      buildPortfolio(COURSE, progress).find((candidate) => candidate.lesson.id === lessonId)

    it('shows the week’s artifact as empty, with the reason, and never as complete', () => {
      const progress = placeOut(emptyProgress(), ['follow-the-packet'], NOW)
      const entry = entryFor(progress, 'follow-the-packet')
      expect(entry).toMatchObject({
        kind: 'placed-out',
        recorded: false,
        status: 'placed-out',
        placedOutAt: NOW.toISOString(),
      })
      expect(entry).not.toHaveProperty('completedAt')
      expect(entry).not.toHaveProperty('keep')
      const markdown = portfolioMarkdown(entry ? [entry] : [], '2026-12-22')
      expect(markdown).toContain('## A request-path diagram')
      expect(markdown).toContain(`**Status:** Placed out (${NOW.toISOString()})`)
      expect(markdown).toContain(PLACED_OUT_REASON)
      expect(markdown).not.toMatch(/complete/i)
    })

    it('lists a placed-out week that has no artifact, so the skip is on the record', () => {
      expect(entryFor(emptyProgress(), 'linux-files-and-logs')).toBeUndefined()
      const progress = placeOut(emptyProgress(), ['linux-files-and-logs'], NOW)
      const entry = entryFor(progress, 'linux-files-and-logs')
      expect(entry?.kind).toBe('placed-out')
      expect(portfolioMarkdown(entry ? [entry] : [], '2026-12-22')).toContain(
        '## Files and logs, on call'
      )
    })

    it('goes back to an ordinary entry once the lesson is finished properly', () => {
      const placed = placeOut(emptyProgress(), ['follow-the-packet', 'linux-files-and-logs'], NOW)
      const finished = ['follow-the-packet', 'linux-files-and-logs'].reduce(
        (progress, id) => setComplete(progress, id, true, NOW),
        placed
      )
      expect(entryFor(finished, 'follow-the-packet')).toMatchObject({
        kind: 'external',
        status: 'complete',
      })
      expect(entryFor(finished, 'linux-files-and-logs')).toBeUndefined()
      const entry = entryFor(finished, 'follow-the-packet')
      expect(portfolioMarkdown(entry ? [entry] : [], '2026-12-22')).toContain(
        `**Status:** Complete (completed ${NOW.toISOString()})`
      )
    })

    it('shows an artifact the learner did make, even after placing out', () => {
      const keep = {
        kind: 'slo',
        sli: 'availability',
        target: 0.999,
        windowDays: 30,
        chosenAt: NOW.toISOString(),
      } as const
      const progress = placeOut(
        setKeep(emptyProgress(), 'inkwell-nines', keep, NOW),
        ['inkwell-nines'],
        NOW
      )
      expect(entryFor(progress, 'inkwell-nines')).toMatchObject({ kind: 'slo', keep })
    })
  })
})
