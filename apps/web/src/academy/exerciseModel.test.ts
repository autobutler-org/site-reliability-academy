import { notStarted, transition } from '@sra/domain/attempt'
import type { Attempt } from '@sra/domain/contract'
import type { Act, Course, RunsIn } from '@sra/domain/course'
import {
  parseActId,
  parseAlertId,
  parseAttemptId,
  parseExerciseId,
  parseLectureId,
  parseModuleId,
} from '@sra/domain/ids'
import { isOk, type Result } from '@sra/domain/result'
import { describe, expect, it } from 'vitest'

import { emptyExerciseState, type ExerciseState } from '../state'
import {
  actRunsIn,
  attemptStatusBadge,
  findExerciseInCourse,
  formatBudgetPercent,
  formatElapsedMs,
  formatExerciseError,
  formatPagingHour,
  formatPagingWindowStatus,
  formatSloLabel,
  hintsForExercise,
  historyAttemptStatus,
  pagingWindowBadge,
  restartDialogCopy,
  sloForExercise,
} from './exerciseModel'

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected ok test fixture')
  return result.value
}

const actId = (raw: string) => must(parseActId(raw))
const moduleId = (raw: string) => must(parseModuleId(raw))
const lectureId = (raw: string) => must(parseLectureId(raw))
const exerciseId = (raw: string) => must(parseExerciseId(raw))
const attemptId = (raw: string) => must(parseAttemptId(raw))

function makeAct(id: string, runsInValues: readonly RunsIn[]): Act {
  return {
    id: actId(id),
    number: 1,
    title: `Act ${id}`,
    modules: runsInValues.map((runsIn, index) => ({
      id: moduleId(`mod-${id}-${index + 1}`),
      number: index + 1,
      title: `Module ${index + 1}`,
      runsIn,
      lectures: [
        {
          id: lectureId(`lec-${id}-${index + 1}`),
          title: `Lecture ${index + 1}`,
          exercise: {
            pressure: 'practice',
            id: exerciseId(`practice-${id}-${index + 1}`),
            title: `Practice ${index + 1}`,
          },
        },
      ],
      outage: {
        pressure: 'module_final',
        id: exerciseId(`outage-${id}-${index + 1}`),
        title: `Outage ${index + 1}`,
        summary: `Summary ${index + 1}`,
      },
    })),
    final: {
      pressure: 'act_final',
      id: exerciseId(`final-${id}`),
      title: `Final ${id}`,
    },
  }
}

function makeAttempt(
  pressure: 'practice' | 'module_final' | 'act_final',
  status: Attempt['state']['status'],
  outcome: 'passed' | 'failed' = 'passed'
): Attempt {
  const id = attemptId('attempt-1')
  const exId = exerciseId('ex-1')
  const policy =
    pressure === 'act_final'
      ? ({ pressure: 'act_final', restartLimit: 2 } as const)
      : ({ pressure } as const)
  const initial = notStarted(exId, policy, 'variant-a')
  if (status === 'not_started') return { id, state: initial }
  const running = must(transition(initial, { type: 'started', at: 1_000 }))
  if (status === 'running') return { id, state: running }
  if (status === 'abandoned') {
    const abandoned = must(
      transition(running, { type: 'restarted', at: 2_000, variant: 'variant-b' })
    )
    return { id, state: abandoned }
  }
  const submitted = must(transition(running, { type: 'submitted', at: 2_000 }))
  if (status === 'submitted') return { id, state: submitted }
  const graded = must(transition(submitted, { type: 'graded', at: 3_000, outcome }))
  return { id, state: graded }
}

describe('exerciseModel', () => {
  it('derives actRunsIn from its modules', () => {
    expect(actRunsIn(makeAct('browser', ['browser']))).toBe('browser')
    expect(actRunsIn(makeAct('cluster', ['cluster']))).toBe('cluster')
    expect(actRunsIn(makeAct('both', ['both']))).toBe('both')
    expect(actRunsIn(makeAct('mixed', ['browser', 'cluster']))).toBe('both')
    expect(actRunsIn(makeAct('empty', []))).toBe('browser')
  })

  it('finds practice, module final, and act final exercises in a course', () => {
    const course: Course = {
      acts: [makeAct('a', ['browser']), makeAct('b', ['cluster'])],
    }

    const practice = findExerciseInCourse(course, exerciseId('practice-a-1'))
    expect(practice?.exercise.pressure).toBe('practice')
    expect(practice?.runsIn).toBe('browser')
    expect(practice?.lecture?.title).toBe('Lecture 1')

    const outage = findExerciseInCourse(course, exerciseId('outage-b-1'))
    expect(outage?.exercise.pressure).toBe('module_final')
    expect(outage?.runsIn).toBe('cluster')
    expect(outage?.module?.title).toBe('Module 1')

    const final = findExerciseInCourse(course, exerciseId('final-b'))
    expect(final?.exercise.pressure).toBe('act_final')
    expect(final?.runsIn).toBe('cluster')
    expect(final?.module).toBeNull()

    expect(findExerciseInCourse(course, exerciseId('missing-exercise'))).toBeNull()
  })

  it('formats elapsed milliseconds into MM:SS and H:MM:SS', () => {
    expect(formatElapsedMs(-500)).toBe('00:00')
    expect(formatElapsedMs(0)).toBe('00:00')
    expect(formatElapsedMs(65_000)).toBe('01:05')
    expect(formatElapsedMs(3_661_000)).toBe('1:01:01')
  })

  it('maps every exercise phase and attempt status to a status badge', () => {
    const base = emptyExerciseState(exerciseId('ex-1'))
    const running = makeAttempt('practice', 'running')

    const cases: readonly [ExerciseState['phase'], string][] = [
      [{ status: 'idle' }, 'Not started'],
      [{ status: 'starting', previous: null }, 'Starting'],
      [{ status: 'loading', attemptId: attemptId('attempt-1'), previous: null }, 'Loading'],
      [
        { status: 'restarting', attempt: running, pause: { status: 'running', totalPausedMs: 0 } },
        'Restarting',
      ],
      [
        { status: 'submitting', attempt: running, pause: { status: 'running', totalPausedMs: 0 } },
        'Submitting',
      ],
      [
        {
          status: 'active',
          attempt: makeAttempt('practice', 'not_started'),
          pause: { status: 'running', totalPausedMs: 0 },
        },
        'Not started',
      ],
      [
        {
          status: 'active',
          attempt: running,
          pause: { status: 'running', totalPausedMs: 0 },
        },
        'Running',
      ],
      [
        {
          status: 'active',
          attempt: running,
          pause: { status: 'paused', pausedAt: 2_000, totalPausedMs: 0 },
        },
        'Paused',
      ],
      [
        {
          status: 'active',
          attempt: makeAttempt('practice', 'submitted'),
          pause: { status: 'running', totalPausedMs: 0 },
        },
        'Submitted',
      ],
      [
        {
          status: 'active',
          attempt: makeAttempt('practice', 'graded', 'passed'),
          pause: { status: 'running', totalPausedMs: 0 },
        },
        'Passed',
      ],
      [
        {
          status: 'active',
          attempt: makeAttempt('practice', 'graded', 'failed'),
          pause: { status: 'running', totalPausedMs: 0 },
        },
        'Failed',
      ],
      [
        {
          status: 'active',
          attempt: makeAttempt('practice', 'abandoned'),
          pause: { status: 'running', totalPausedMs: 0 },
        },
        'Abandoned',
      ],
    ]

    for (const [phase, expectedLabel] of cases) {
      expect(attemptStatusBadge({ ...base, phase }).label).toBe(expectedLabel)
    }
  })

  it('maps every history attempt status', () => {
    expect(historyAttemptStatus(makeAttempt('practice', 'not_started')).label).toBe('Not started')
    expect(historyAttemptStatus(makeAttempt('practice', 'running')).label).toBe('Restarted')
    expect(historyAttemptStatus(makeAttempt('practice', 'submitted')).label).toBe('Submitted')
    expect(historyAttemptStatus(makeAttempt('practice', 'graded', 'passed')).label).toBe('Passed')
    expect(historyAttemptStatus(makeAttempt('practice', 'graded', 'failed')).label).toBe('Failed')
    expect(historyAttemptStatus(makeAttempt('practice', 'abandoned')).label).toBe('Abandoned')
  })

  it('formats API and domain transition errors', () => {
    expect(
      formatExerciseError({
        source: 'api',
        error: { code: 'restart_limit_reached', message: 'limit', restartLimit: 2 },
      })
    ).toContain('2 restarts allowed')

    expect(
      formatExerciseError({
        source: 'api',
        error: { code: 'network', message: 'Network unavailable' },
      })
    ).toBe('Network unavailable')

    expect(
      formatExerciseError({
        source: 'transition',
        error: { reason: 'restart_limit_reached', restartLimit: 2 },
      })
    ).toContain('2 restarts allowed')

    expect(
      formatExerciseError({
        source: 'transition',
        error: { reason: 'restart_needs_new_variant', variant: 'variant-a' },
      })
    ).toContain('variant-a')

    expect(
      formatExerciseError({
        source: 'transition',
        error: { reason: 'event_not_allowed', status: 'graded', event: 'submitted' },
      })
    ).toContain('graded')

    const alertId = must(parseAlertId('alert-1'))
    expect(
      formatExerciseError({
        source: 'transition',
        error: { reason: 'alert_not_found', alertId },
      })
    ).toBe('Alert alert-1 was not found.')

    expect(
      formatExerciseError({
        source: 'transition',
        error: {
          reason: 'alert_not_actionable',
          alertId,
          status: 'resolved',
          event: 'alert_acknowledged',
        },
      })
    ).toBe('Action alert_acknowledged is not allowed while the alert is resolved.')
  })

  it('explains what resets and what stays for every pressure level and clock preference', () => {
    const practiceSame = restartDialogCopy(makeAttempt('practice', 'running'), 'timed', 'same')
    expect(practiceSame.willKeep.join(' ')).toMatch(/notes are kept/i)
    expect(practiceSame.willReset.join(' ')).toMatch(/same variant \(variant-a\)/i)

    const practiceNew = restartDialogCopy(makeAttempt('practice', 'running'), 'timed', 'new')
    expect(practiceNew.willReset.join(' ')).toMatch(/new variant/i)

    const timedOutage = restartDialogCopy(makeAttempt('module_final', 'running'), 'timed')
    expect(timedOutage.willReset.join(' ')).toMatch(/clock resets/i)
    expect(timedOutage.willReset.join(' ')).toMatch(/new variant/i)
    expect(timedOutage.willKeep.join(' ')).toMatch(/notes are kept/i)

    const untimedOutage = restartDialogCopy(makeAttempt('module_final', 'running'), 'untimed')
    expect(untimedOutage.willKeep.join(' ')).toMatch(/Untimed mode stays active/i)
    expect(untimedOutage.willReset.join(' ')).not.toMatch(/clock resets/i)

    const timedFinal = restartDialogCopy(makeAttempt('act_final', 'running'), 'timed')
    expect(timedFinal.willReset.join(' ')).toMatch(/restart 1 of 2/i)
    expect(timedFinal.willReset.join(' ')).toMatch(/1 remaining/i)

    const untimedFinal = restartDialogCopy(makeAttempt('act_final', 'running'), 'untimed')
    expect(untimedFinal.willKeep.join(' ')).toMatch(/Untimed mode stays active/i)
  })

  it('provides progressive hints only for practice and formats SLO and paging window status', () => {
    const course: Course = {
      acts: [
        {
          ...makeAct('a', ['browser']),
          modules: [
            {
              ...makeAct('a', ['browser']).modules[0]!,
              lectures: [
                {
                  id: lectureId('lec-brief'),
                  title: 'Lecture with brief',
                  brief:
                    'Opening concept paragraph.\n\nIn the practice exercise, inspect the missing replica.',
                  exercise: {
                    pressure: 'practice',
                    id: exerciseId('practice-brief'),
                    title: 'Brief practice',
                  },
                },
                {
                  id: lectureId('lec-plain'),
                  title: 'Lecture without brief',
                  exercise: {
                    pressure: 'practice',
                    id: exerciseId('practice-plain'),
                    title: 'Plain practice',
                  },
                },
              ],
            },
          ],
        },
      ],
    }

    const withBrief = findExerciseInCourse(course, exerciseId('practice-brief'))!
    const briefHints = hintsForExercise(withBrief)
    expect(briefHints).toHaveLength(3)
    expect(briefHints[0]?.text).toBe('Opening concept paragraph.')
    expect(briefHints[1]?.text).toContain('inspect the missing replica')

    const plainPractice = findExerciseInCourse(course, exerciseId('practice-plain'))!
    expect(hintsForExercise(plainPractice)).toHaveLength(3)

    const outage = findExerciseInCourse(course, exerciseId('outage-a-1'))!
    const final = findExerciseInCourse(course, exerciseId('final-a'))!
    expect(hintsForExercise(outage)).toEqual([])
    expect(hintsForExercise(final)).toEqual([])

    expect(formatSloLabel(sloForExercise(outage))).toBe('30-day 99.9% SLO')
    expect(formatSloLabel(sloForExercise(final))).toBe('7-day 99.5% SLO')
    expect(formatSloLabel({ target: 0.99, windowMs: 6 * 3_600_000 })).toBe('6-hour 99% SLO')
    expect(formatBudgetPercent(12.34)).toBe('12.3%')
    expect(formatBudgetPercent(-1)).toBe('0.0%')
    expect(formatPagingHour(9)).toBe('09:00')

    const window = { enabled: true, timeZone: 'America/New_York', startHour: 9, endHour: 18 }
    expect(pagingWindowBadge({ status: 'opted_out' }).label).toBe('Opt-in paging off')
    expect(pagingWindowBadge({ status: 'open', localHour: 10, timeZone: 'UTC' }).label).toBe(
      'Within paging window'
    )
    expect(
      pagingWindowBadge({
        status: 'quiet',
        localHour: 22,
        timeZone: 'UTC',
        startHour: 9,
        endHour: 18,
      }).label
    ).toBe('Quiet hours')

    expect(formatPagingWindowStatus({ status: 'opted_out' }, window)).toMatch(
      /Opt-in paging is off/
    )
    expect(
      formatPagingWindowStatus(
        { status: 'open', localHour: 10, timeZone: 'America/New_York' },
        window
      )
    ).toMatch(/Inside your paging window.*09:00–18:00 America\/New_York/)
    expect(
      formatPagingWindowStatus(
        { status: 'quiet', localHour: 23, timeZone: 'America/New_York', startHour: 9, endHour: 18 },
        window
      )
    ).toMatch(/Outside your paging window.*suppressed/)
  })
})
