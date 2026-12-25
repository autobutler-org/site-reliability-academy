import {
  areStakeholdersActive,
  calculateErrorBudget,
  evaluatePagingWindow,
  remainingRestarts,
  type ErrorBudgetSnapshot,
  type PagingWindowEvaluation,
} from '@sra/domain/attempt'
import type {
  Alert,
  AlertId,
  Attempt,
  ExerciseId,
  GradeRecord,
  LectureId,
  LectureQuizQuestionResult,
  Message,
  Pressure,
  Slo,
  StatusPageUpdate,
  VideoManifestEntry,
} from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'

import {
  emptyExerciseState,
  emptyLectureState,
  findAttemptById,
  PREVENTION_FROM_ACT,
  REMATCH_FROM_ACT,
} from './reducer'
import type {
  AlertActionKind,
  AlertFilter,
  AppState,
  DebriefStage,
  DebriefState,
  ExerciseState,
  LectureQuizState,
  LectureState,
  PostmortemRecord,
  SignedPlaybackState,
} from './types'

export const getExerciseState = (state: AppState, exerciseId: ExerciseId): ExerciseState =>
  state.exercises.find((entry) => entry.exerciseId === exerciseId) ?? emptyExerciseState(exerciseId)

export const selectActiveAttempt = (state: AppState, exerciseId: ExerciseId): Attempt | null => {
  const { phase } = getExerciseState(state, exerciseId)
  switch (phase.status) {
    case 'idle':
      return null
    case 'starting':
    case 'loading':
      return phase.previous
    case 'active':
    case 'restarting':
    case 'submitting':
      return phase.attempt
    default:
      return assertNever(phase)
  }
}

export const canPauseExercise = (exercise: ExerciseState): boolean =>
  exercise.phase.status === 'active' &&
  exercise.phase.attempt.state.status === 'running' &&
  exercise.phase.attempt.state.policy.pressure === 'practice'

export const canRestartExercise = (exercise: ExerciseState): boolean => {
  if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
    return false
  }
  const { policy, restarts } = exercise.phase.attempt.state
  switch (policy.pressure) {
    case 'practice':
    case 'module_final':
      return true
    case 'act_final':
      return restarts < policy.restartLimit
    default:
      return assertNever(policy)
  }
}

export const selectEffectiveElapsedMs = (exercise: ExerciseState, now: number): number | null => {
  if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
    return null
  }
  if (
    exercise.phase.attempt.state.policy.pressure === 'practice' ||
    exercise.clockPreference === 'untimed'
  ) {
    return null
  }
  return Math.max(
    0,
    now - exercise.phase.attempt.state.startedAt - exercise.phase.pause.totalPausedMs
  )
}

export const selectRemainingRestarts = (exercise: ExerciseState): number | null => {
  const attempt = attemptFromPhase(exercise.phase)
  return attempt === null ? null : remainingRestarts(attempt.state.policy, attempt.state.restarts)
}

export const selectStakeholdersActive = (exercise: ExerciseState, pressure: Pressure): boolean =>
  areStakeholdersActive(pressure, exercise.stakeholdersEnabled)

export const selectHintsUsed = (exercise: ExerciseState): number => exercise.hintsRevealed

export const selectErrorBudget = (
  exercise: ExerciseState,
  slo: Slo,
  now: number
): ErrorBudgetSnapshot | null => {
  const attempt = attemptFromPhase(exercise.phase)
  if (attempt === null) return null
  const pause =
    exercise.phase.status === 'active' ||
    exercise.phase.status === 'restarting' ||
    exercise.phase.status === 'submitting'
      ? exercise.phase.pause
      : { status: 'running' as const, totalPausedMs: 0 }
  const effectiveNow = pause.status === 'paused' ? pause.pausedAt : now
  return calculateErrorBudget(attempt.state, slo, effectiveNow, pause.totalPausedMs)
}

export const selectPagingWindowStatus = (state: AppState, now: number): PagingWindowEvaluation => {
  const result = evaluatePagingWindow(state.pagingWindow, now)
  return result.kind === 'ok' ? result.value : { status: 'opted_out' }
}

const selectActiveAttemptId = (exercise: ExerciseState): Attempt['id'] | null =>
  attemptFromPhase(exercise.phase)?.id ?? null

const attemptFromPhase = (phase: ExerciseState['phase']): Attempt | null => {
  switch (phase.status) {
    case 'idle':
      return null
    case 'starting':
    case 'loading':
      return phase.previous
    case 'active':
    case 'restarting':
    case 'submitting':
      return phase.attempt
    default:
      return assertNever(phase)
  }
}

export const selectSavedAttempts = (state: AppState): readonly Attempt[] =>
  state.exercises.flatMap((exercise) => {
    const attempt = attemptFromPhase(exercise.phase)
    return attempt === null ? exercise.history : [...exercise.history, attempt]
  })

export const selectSavedGradeRecords = (state: AppState): readonly GradeRecord[] =>
  state.gradeRecords

export const selectAttemptAlerts = (exercise: ExerciseState): readonly Alert[] => {
  const attempt = attemptFromPhase(exercise.phase)
  if (attempt === null || attempt.state.status === 'not_started') return []
  return attempt.state.alerts
}

export const selectFilteredAlerts = (
  alerts: readonly Alert[],
  filter: AlertFilter
): readonly Alert[] => {
  switch (filter) {
    case 'all':
      return alerts
    case 'firing':
    case 'acknowledged':
    case 'silenced':
    case 'resolved':
      return alerts.filter((alert) => alert.status === filter)
    default:
      return assertNever(filter)
  }
}

export const selectAlertCounts = (
  alerts: readonly Alert[]
): Readonly<Record<AlertFilter, number>> => ({
  firing: alerts.filter((alert) => alert.status === 'firing').length,
  acknowledged: alerts.filter((alert) => alert.status === 'acknowledged').length,
  silenced: alerts.filter((alert) => alert.status === 'silenced').length,
  resolved: alerts.filter((alert) => alert.status === 'resolved').length,
  all: alerts.length,
})

export const selectAlertFiringDurationMs = (alert: Alert, now: number): number =>
  alert.status === 'resolved'
    ? Math.max(0, alert.resolvedAt - alert.firedAt)
    : Math.max(0, now - alert.firedAt)

export const selectSilenceRemainingMs = (alert: Alert, now: number): number | null =>
  alert.status === 'silenced' ? Math.max(0, alert.silencedUntil - now) : null

export const selectPendingAlertAction = (
  exercise: ExerciseState,
  alertId: AlertId
): AlertActionKind | null =>
  exercise.alerts.pendingActions.find((entry) => entry.alertId === alertId)?.kind ?? null

export const canAcknowledgeAlert = (exercise: ExerciseState, alert: Alert): boolean =>
  exercise.phase.status === 'active' &&
  exercise.phase.attempt.state.status === 'running' &&
  alert.status === 'firing' &&
  selectPendingAlertAction(exercise, alert.id) === null

export const canSilenceAlert = (exercise: ExerciseState, alert: Alert): boolean =>
  exercise.phase.status === 'active' &&
  exercise.phase.attempt.state.status === 'running' &&
  alert.status !== 'resolved' &&
  selectPendingAlertAction(exercise, alert.id) === null

export const selectAttemptMessages = (exercise: ExerciseState): readonly Message[] => {
  const attempt = attemptFromPhase(exercise.phase)
  if (attempt === null || attempt.state.status === 'not_started') return []
  return attempt.state.messages
}

export const selectIncidentTimeline = (exercise: ExerciseState): readonly Message[] => {
  const apiMessages = selectAttemptMessages(exercise)
  const knownIds = new Set(apiMessages.map((message) => message.id))
  const combined = [
    ...apiMessages,
    ...exercise.room.scriptedMessages.filter((message) => !knownIds.has(message.id)),
  ]
  return [...combined].sort((left, right) => left.at - right.at)
}

export type StatusUpdateMessage = Message & { readonly statusUpdate: StatusPageUpdate }

const isStatusUpdateMessage = (message: Message): message is StatusUpdateMessage =>
  message.statusUpdate !== undefined

export const selectStatusUpdateHistory = (
  exercise: ExerciseState
): readonly StatusUpdateMessage[] => selectIncidentTimeline(exercise).filter(isStatusUpdateMessage)

export const selectLatestStatusUpdate = (exercise: ExerciseState): StatusUpdateMessage | null => {
  const updates = selectStatusUpdateHistory(exercise)
  return updates[updates.length - 1] ?? null
}

export const canPostRoomMessage = (exercise: ExerciseState): boolean =>
  exercise.phase.status === 'active' &&
  exercise.phase.attempt.state.status === 'running' &&
  exercise.room.post.status === 'idle'

export const isIncidentClosing = (exercise: ExerciseState): boolean => {
  const attempt = attemptFromPhase(exercise.phase)
  if (attempt === null || attempt.state.status === 'not_started') return false
  if (attempt.state.status === 'submitted') return true
  if (attempt.state.status === 'graded') return attempt.state.outcome === 'passed'
  if (attempt.state.status !== 'running') return false
  const latest = selectLatestStatusUpdate(exercise)
  return latest?.statusUpdate.status === 'resolved' && exercise.room.symptomCleared
}

export const getLectureState = (state: AppState, lectureId: LectureId): LectureState =>
  state.lectures.find((entry) => entry.lectureId === lectureId) ?? emptyLectureState(lectureId)

export const selectVideoManifestEntry = (
  state: AppState,
  lectureId: LectureId
): VideoManifestEntry | null =>
  state.videoManifest.status === 'ready'
    ? (state.videoManifest.entries.find((entry) => entry.lectureId === lectureId) ?? null)
    : null

export const selectLecturePlaybackExpired = (playback: SignedPlaybackState, now: number): boolean =>
  playback.status === 'ready' && now >= playback.playback.expiresAt

export const selectLectureQuizAnswer = (
  quiz: LectureQuizState,
  questionId: string
): string | undefined =>
  quiz.answers.find((entry) => entry.questionId === questionId)?.selectedOptionId

export const selectLectureQuizQuestionResult = (
  quiz: LectureQuizState,
  questionId: string
): LectureQuizQuestionResult | null => {
  switch (quiz.phase.status) {
    case 'idle':
      return null
    case 'submitting':
      return quiz.phase.lastResult?.results.find((entry) => entry.questionId === questionId) ?? null
    case 'graded':
      return quiz.phase.result.results.find((entry) => entry.questionId === questionId) ?? null
    default:
      return assertNever(quiz.phase)
  }
}

export type DebriefStep = Exclude<DebriefStage, 'closed'>

export const debriefStepsForAct = (actNumber: number): readonly DebriefStep[] => [
  'outage',
  'debrief',
  ...(actNumber >= REMATCH_FROM_ACT ? (['rematch'] as const) : []),
  ...(actNumber >= PREVENTION_FROM_ACT ? (['prevention'] as const) : []),
]

export const selectDebriefAttempt = (exercise: ExerciseState): Attempt | null =>
  exercise.debrief.stage === 'outage' ? null : findAttemptById(exercise, exercise.debrief.attemptId)

export const selectPostmortemRecord = (debrief: DebriefState): PostmortemRecord | null => {
  switch (debrief.stage) {
    case 'outage':
    case 'debrief':
      return null
    case 'rematch':
    case 'prevention':
    case 'closed':
      return debrief.postmortem
    default:
      return assertNever(debrief)
  }
}

export type OpenActionItem = {
  readonly index: number
  readonly description: string
}

export type Handoff = {
  readonly handoffNote: string
  readonly openActionItems: readonly OpenActionItem[]
}

export const selectHandoff = (state: AppState, exerciseId: ExerciseId): Handoff | null => {
  const record = selectPostmortemRecord(getExerciseState(state, exerciseId).debrief)
  if (record === null) return null
  const handoffNote = record.draft.handoffNote.trim()
  const openActionItems = record.actionItems.flatMap((item, index) =>
    item.status === 'open' ? [{ index, description: item.description }] : []
  )
  return handoffNote === '' && openActionItems.length === 0
    ? null
    : { handoffNote, openActionItems }
}

export type RematchIncident = {
  readonly title: string
  readonly summary: string | null
}

const REMATCH_PROMPT = [
  'You are on call. Work this incident from the evidence below, as if it were live.',
  'Say what you think the causal chain is and which piece of evidence supports each step. Say what you would check next and what you would do to mitigate. Give a confidence for each claim, and say "not enough evidence" where that is the truth.',
]

const minutesAfter = (at: number, startedAt: number): string =>
  `+${Math.max(0, Math.round((at - startedAt) / 60_000))} min`

const bundleSender = (message: Message): string | null => {
  switch (message.sender.kind) {
    case 'learner':
      return null
    case 'system':
      return 'System'
    case 'stakeholder':
      return `${message.sender.name} (${message.sender.role})`
    default:
      return assertNever(message.sender)
  }
}

const bundleSection = (heading: string, lines: readonly string[], empty: string): string =>
  [heading, ...(lines.length === 0 ? [`- ${empty}`] : lines)].join('\n')

export const selectRematchBundle = (
  exercise: ExerciseState,
  incident: RematchIncident
): string | null => {
  const attempt = selectDebriefAttempt(exercise)
  if (attempt === null || attempt.state.status === 'not_started') return null
  const { startedAt, alerts, messages } = attempt.state
  const scripted =
    selectActiveAttemptId(exercise) === attempt.id ? exercise.room.scriptedMessages : []
  const roomLines = [...scripted, ...messages]
    .sort((left, right) => left.at - right.at)
    .flatMap((message) => {
      const sender = bundleSender(message)
      return sender === null
        ? []
        : [`- ${minutesAfter(message.at, startedAt)} ${sender}: ${message.body}`]
    })
  const alertLines = [...alerts]
    .sort((left, right) => left.firedAt - right.firedAt)
    .map((alert) =>
      [
        `- ${minutesAfter(alert.firedAt, startedAt)} [${alert.severity}] ${alert.name}:`,
        alert.annotations.summary,
        alert.annotations.description,
      ]
        .filter((part) => part !== '')
        .join(' ')
    )
  return [
    ...REMATCH_PROMPT,
    [`Incident: ${incident.title}`, ...(incident.summary === null ? [] : [incident.summary])].join(
      '\n'
    ),
    bundleSection('Alerts (time after the incident began)', alertLines, 'No alerts fired.'),
    bundleSection(
      'Incident room (time after the incident began)',
      roomLines,
      'Nobody wrote in the incident room.'
    ),
  ].join('\n\n')
}
