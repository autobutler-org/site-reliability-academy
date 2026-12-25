import {
  DEFAULT_OUTAGE_SLO,
  type PagingWindow,
  type PagingWindowEvaluation,
  type VariantChoice,
} from '@sra/domain/attempt'
import type { Attempt, Hint, Slo } from '@sra/domain/contract'
import type { Act, Course, Exercise, Lecture, Module, Pressure, RunsIn } from '@sra/domain/course'
import { assertNever } from '@sra/domain/exhaustive'
import type { ExerciseId } from '@sra/domain/ids'

import type { ClockPreference, ExerciseError, ExerciseState } from '../state'
import type { BadgeTone } from '../ui'

export type ExerciseEntry = {
  readonly exercise: Exercise
  readonly act: Act
  readonly module: Module | null
  readonly lecture: Lecture | null
  readonly runsIn: RunsIn
}

export type ExerciseMeta = {
  readonly label: string
  readonly detail: string
}

export type StatusBadge = {
  readonly label: string
  readonly tone: BadgeTone
}

export type RestartDialogCopy = {
  readonly willReset: readonly string[]
  readonly willKeep: readonly string[]
}

export const RUNS_IN_META: Readonly<Record<RunsIn, ExerciseMeta>> = {
  browser: {
    label: 'Browser',
    detail: 'Runs in your browser with no cluster setup.',
  },
  cluster: {
    label: 'Cluster',
    detail: 'Runs on your cluster.',
  },
  both: {
    label: 'Browser and cluster',
    detail: 'Runs in your browser and on your cluster.',
  },
}

export const PRESSURE_META: Readonly<
  Record<Pressure, ExerciseMeta & { readonly tone: BadgeTone }>
> = {
  practice: {
    label: 'Practice',
    detail:
      'Untimed, pauseable at any time, progressive hints, optional scripted stakeholders, and unlimited restarts on the same or a new variant.',
    tone: 'neutral',
  },
  module_final: {
    label: 'Module final',
    detail:
      'No AI during outages, hints disabled, stakeholders on, timed by default (untimed opt-in gives the same grade), and restarts assign a new variant.',
    tone: 'accent',
  },
  act_final: {
    label: 'Act final',
    detail:
      'No AI during outages, hints disabled, stakeholders on, timed by default (untimed opt-in gives the same grade), and limited restarts with a new variant.',
    tone: 'accent',
  },
}

const ACT_FINAL_SLO: Slo = {
  target: 0.995,
  windowMs: 7 * 24 * 60 * 60 * 1_000,
}

export const PAGING_TIME_ZONES: readonly string[] = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Australia/Sydney',
]

export const PAGING_START_HOURS: readonly number[] = Array.from({ length: 24 }, (_, hour) => hour)

export const PAGING_END_HOURS: readonly number[] = Array.from(
  { length: 24 },
  (_, index) => index + 1
)

export function actRunsIn(act: Act): RunsIn {
  const hasBrowser = act.modules.some(
    (module) => module.runsIn === 'browser' || module.runsIn === 'both'
  )
  const hasCluster = act.modules.some(
    (module) => module.runsIn === 'cluster' || module.runsIn === 'both'
  )
  if (hasBrowser && hasCluster) return 'both'
  if (hasCluster) return 'cluster'
  return 'browser'
}

export function findExerciseInCourse(course: Course, exerciseId: ExerciseId): ExerciseEntry | null {
  for (const act of course.acts) {
    if (act.final.id === exerciseId) {
      return {
        exercise: act.final,
        act,
        module: null,
        lecture: null,
        runsIn: actRunsIn(act),
      }
    }
    for (const module of act.modules) {
      if (module.outage.id === exerciseId) {
        return {
          exercise: module.outage,
          act,
          module,
          lecture: null,
          runsIn: module.runsIn,
        }
      }
      for (const lecture of module.lectures) {
        if (lecture.exercise.id === exerciseId) {
          return {
            exercise: lecture.exercise,
            act,
            module,
            lecture,
            runsIn: module.runsIn,
          }
        }
      }
    }
  }
  return null
}

const padTwo = (value: number): string => String(value).padStart(2, '0')

export function formatElapsedMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1_000))
  const hours = Math.floor(totalSeconds / 3_600)
  const minutes = Math.floor((totalSeconds % 3_600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${hours}:${padTwo(minutes)}:${padTwo(seconds)}`
  }
  return `${padTwo(minutes)}:${padTwo(seconds)}`
}

export function attemptStatusBadge(exercise: ExerciseState): StatusBadge {
  switch (exercise.phase.status) {
    case 'idle':
      return { label: 'Not started', tone: 'neutral' }
    case 'starting':
      return { label: 'Starting', tone: 'accent' }
    case 'loading':
      return { label: 'Loading', tone: 'accent' }
    case 'restarting':
      return { label: 'Restarting', tone: 'accent' }
    case 'submitting':
      return { label: 'Submitting', tone: 'accent' }
    case 'active': {
      const { state } = exercise.phase.attempt
      switch (state.status) {
        case 'not_started':
          return { label: 'Not started', tone: 'neutral' }
        case 'running':
          return exercise.phase.pause.status === 'paused'
            ? { label: 'Paused', tone: 'neutral' }
            : { label: 'Running', tone: 'accent' }
        case 'submitted':
          return { label: 'Submitted', tone: 'accent' }
        case 'graded':
          return state.outcome === 'passed'
            ? { label: 'Passed', tone: 'success' }
            : { label: 'Failed', tone: 'danger' }
        case 'abandoned':
          return { label: 'Abandoned', tone: 'neutral' }
        default:
          return assertNever(state)
      }
    }
    default:
      return assertNever(exercise.phase)
  }
}

export function historyAttemptStatus(attempt: Attempt): StatusBadge {
  switch (attempt.state.status) {
    case 'not_started':
      return { label: 'Not started', tone: 'neutral' }
    case 'running':
      return { label: 'Restarted', tone: 'neutral' }
    case 'submitted':
      return { label: 'Submitted', tone: 'accent' }
    case 'graded':
      return attempt.state.outcome === 'passed'
        ? { label: 'Passed', tone: 'success' }
        : { label: 'Failed', tone: 'danger' }
    case 'abandoned':
      return { label: 'Abandoned', tone: 'neutral' }
    default:
      return assertNever(attempt.state)
  }
}

export function formatExerciseError(error: ExerciseError): string {
  switch (error.source) {
    case 'api': {
      const apiError = error.error
      switch (apiError.code) {
        case 'restart_limit_reached':
          return `Restart limit reached (${apiError.restartLimit} restarts allowed for this final).`
        case 'unauthorized':
        case 'forbidden':
        case 'not_found':
        case 'bad_request':
        case 'conflict':
        case 'server_error':
        case 'network':
        case 'invalid_response':
          return apiError.message
        default:
          return assertNever(apiError)
      }
    }
    case 'transition': {
      const failure = error.error
      switch (failure.reason) {
        case 'restart_limit_reached':
          return `Restart limit reached (${failure.restartLimit} restarts allowed).`
        case 'restart_needs_new_variant':
          return `Restart requires a different variant than ${failure.variant}.`
        case 'event_not_allowed':
          return `Action ${failure.event} is not allowed while the attempt is ${failure.status}.`
        case 'alert_not_found':
          return `Alert ${failure.alertId} was not found.`
        case 'alert_not_actionable':
          return `Action ${failure.event} is not allowed while the alert is ${failure.status}.`
        default:
          return assertNever(failure)
      }
    }
    default:
      return assertNever(error)
  }
}

export function hintsForExercise(entry: ExerciseEntry): readonly Hint[] {
  if (entry.exercise.pressure !== 'practice') return []
  const paragraphs = (entry.lecture?.brief ?? '')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
  const scenarioCue = paragraphs[paragraphs.length - 1]
  const conceptCue = paragraphs.length > 1 ? paragraphs[0] : undefined

  return [
    {
      id: 'inspect-symptoms',
      text:
        conceptCue ??
        'Start by reading the active symptom checks and alerts before changing anything so you know what users experience.',
    },
    {
      id: 'narrow-cause',
      text:
        scenarioCue ??
        `Compare the live state in "${entry.exercise.title}" against the expected baseline to isolate what changed.`,
    },
    {
      id: 'verify-and-document',
      text: 'Apply the smallest targeted fix, confirm every symptom check clears, and capture the causal chain in your investigation notes before submitting.',
    },
  ]
}

export function sloForExercise(entry: ExerciseEntry): Slo {
  return entry.exercise.pressure === 'act_final' ? ACT_FINAL_SLO : DEFAULT_OUTAGE_SLO
}

const MS_PER_DAY = 24 * 60 * 60 * 1_000
const MS_PER_HOUR = 60 * 60 * 1_000

export function formatSloLabel(slo: Slo): string {
  const targetPercent = Number((slo.target * 100).toFixed(3))
  if (slo.windowMs % MS_PER_DAY === 0) {
    const days = slo.windowMs / MS_PER_DAY
    return `${days}-day ${targetPercent}% SLO`
  }
  const hours = Math.max(1, Math.round(slo.windowMs / MS_PER_HOUR))
  return `${hours}-hour ${targetPercent}% SLO`
}

export function formatBudgetPercent(percent: number): string {
  return `${Math.max(0, percent).toFixed(1)}%`
}

export function formatPagingHour(hour: number): string {
  return `${padTwo(hour)}:00`
}

export function pagingWindowBadge(evaluation: PagingWindowEvaluation): StatusBadge {
  switch (evaluation.status) {
    case 'opted_out':
      return { label: 'Opt-in paging off', tone: 'neutral' }
    case 'open':
      return { label: 'Within paging window', tone: 'success' }
    case 'quiet':
      return { label: 'Quiet hours', tone: 'accent' }
    default:
      return assertNever(evaluation)
  }
}

export function formatPagingWindowStatus(
  evaluation: PagingWindowEvaluation,
  window: PagingWindow
): string {
  const range = `${formatPagingHour(window.startHour)}–${formatPagingHour(window.endHour)} ${window.timeZone}`
  switch (evaluation.status) {
    case 'opted_out':
      return 'Opt-in paging is off. Nothing pages you outside sessions you start yourself.'
    case 'open':
      return `Inside your paging window (${range}; current local hour ${formatPagingHour(evaluation.localHour)}).`
    case 'quiet':
      return `Outside your paging window (${range}; current local hour ${formatPagingHour(evaluation.localHour)}). Overnight and out-of-window pages are suppressed.`
    default:
      return assertNever(evaluation)
  }
}

export function restartDialogCopy(
  attempt: Attempt,
  clockPreference: ClockPreference,
  variantChoice: VariantChoice = 'same'
): RestartDialogCopy {
  const { policy, restarts, variant } = attempt.state
  const clockLine =
    clockPreference === 'timed'
      ? 'The elapsed clock resets to 00:00 for the new attempt.'
      : 'Untimed mode stays active, with no clock shown.'

  switch (policy.pressure) {
    case 'practice':
      return {
        willReset: [
          variantChoice === 'same'
            ? `The current practice attempt ends and a fresh attempt starts on the same variant (${variant}).`
            : 'The current practice attempt ends and a fresh attempt starts on a new variant.',
          'Any exercise state and revealed hints from this attempt are cleared.',
        ],
        willKeep: [
          'Your written notes are kept and will not be destroyed.',
          'Practice restarts are unlimited.',
        ],
      }
    case 'module_final':
      return {
        willReset: [
          'The current attempt is abandoned and a new variant is assigned.',
          ...(clockPreference === 'timed' ? [clockLine] : []),
        ],
        willKeep: [
          'Your written notes are kept and will not be destroyed.',
          ...(clockPreference === 'untimed' ? [clockLine] : []),
        ],
      }
    case 'act_final':
      return {
        willReset: [
          'The current attempt is abandoned and a new variant is assigned.',
          `This uses restart ${restarts + 1} of ${policy.restartLimit} (${Math.max(0, policy.restartLimit - restarts - 1)} remaining afterwards).`,
          ...(clockPreference === 'timed' ? [clockLine] : []),
        ],
        willKeep: [
          'Your written notes are kept and will not be destroyed.',
          ...(clockPreference === 'untimed' ? [clockLine] : []),
        ],
      }
    default:
      return assertNever(policy)
  }
}
