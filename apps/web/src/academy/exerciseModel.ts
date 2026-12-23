import type { Attempt } from '@sra/domain/contract'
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
    detail: 'Untimed, unlimited restarts, and can be paused at any time.',
    tone: 'neutral',
  },
  module_final: {
    label: 'Module final',
    detail:
      'Timed by default (you can switch to untimed for the same grade); restarting assigns a new variant.',
    tone: 'accent',
  },
  act_final: {
    label: 'Act final',
    detail:
      'Timed by default (you can switch to untimed for the same grade); limited restarts with a new variant.',
    tone: 'accent',
  },
}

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

export function restartDialogCopy(
  attempt: Attempt,
  clockPreference: ClockPreference
): RestartDialogCopy {
  const { policy, restarts } = attempt.state
  const clockLine =
    clockPreference === 'timed'
      ? 'The elapsed clock resets to 00:00 for the new attempt.'
      : 'Untimed mode stays active, with no clock shown.'

  switch (policy.pressure) {
    case 'practice':
      return {
        willReset: [
          'The current practice attempt ends and a fresh attempt begins.',
          'Any exercise state from this attempt is cleared.',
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
          `This uses restart ${restarts + 1} of ${policy.restartLimit}.`,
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
