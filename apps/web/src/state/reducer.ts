import {
  areStakeholdersActive,
  DEFAULT_PAGING_WINDOW,
  revealNextHint,
  transition,
  validatePagingWindow,
} from '@sra/domain/attempt'
import {
  CommitShaSchema,
  type Alert,
  type AlertId,
  type ApiError,
  type Attempt,
  type AttemptId,
  type ExerciseId,
  type Grade,
  type LectureId,
  type LectureQuizChoice,
  type Message,
  type PostmortemSubmission,
  type Sender,
  type SignedPlaybackResponse,
  type StartAttemptRequest,
} from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'
import { parseMessageId, parseStakeholderId } from '@sra/domain/ids'
import { parseWith } from '@sra/domain/parse'

import { debriefForAttempt, knownPrevention, toPersistedState } from './persistence'
import type {
  AccountAction,
  AppEffect,
  AppEvent,
  AppState,
  BlameFinding,
  DebriefState,
  ExerciseAlertsState,
  ExerciseRoomState,
  ExerciseState,
  LectureQuizState,
  LectureState,
  PauseState,
  PendingAlertAction,
  PostmortemDraft,
  PostmortemSection,
  SignedPlaybackState,
  UpdateResult,
} from './types'

const runningPause = (totalPausedMs = 0): PauseState => ({
  status: 'running',
  totalPausedMs,
})

export const emptyAlertsState = (): ExerciseAlertsState => ({
  sync: { status: 'idle' },
  pendingActions: [],
  error: null,
})

export const emptyRoomState = (): ExerciseRoomState => ({
  post: { status: 'idle' },
  error: null,
  scriptedMessages: [],
  firedBeatIds: [],
  symptomCleared: false,
})

export const emptyExerciseState = (exerciseId: ExerciseId): ExerciseState => ({
  exerciseId,
  phase: { status: 'idle' },
  history: [],
  draftNote: '',
  clockPreference: 'timed',
  hintsRevealed: 0,
  stakeholdersEnabled: false,
  lastError: null,
  alerts: emptyAlertsState(),
  room: emptyRoomState(),
  debrief: { stage: 'outage' },
})

export const emptyLectureQuizState = (): LectureQuizState => ({
  answers: [],
  phase: { status: 'idle' },
  error: null,
})

export const emptyLectureState = (lectureId: LectureId): LectureState => ({
  lectureId,
  positionSeconds: 0,
  playback: { status: 'idle' },
  quiz: emptyLectureQuizState(),
})

export const initialAppState = (): AppState => ({
  session: { status: 'anonymous' },
  grades: [],
  gradeRecords: [],
  exercises: [],
  videoManifest: { status: 'idle' },
  lectures: [],
  pagingWindow: DEFAULT_PAGING_WINDOW,
  storage: { status: 'ok' },
})

const noEffects = (state: AppState): UpdateResult => ({ state, effects: [] })

const withSave = (state: AppState, extra: readonly AppEffect[] = []): UpdateResult => {
  const next: AppState =
    state.storage.status === 'save_failed' ? { ...state, storage: { status: 'ok' } } : state
  return {
    state: next,
    effects: [...extra, { type: 'storage_save', snapshot: toPersistedState(next) }],
  }
}

const findOrCreateExercise = (state: AppState, exerciseId: ExerciseId): ExerciseState =>
  state.exercises.find((entry) => entry.exerciseId === exerciseId) ?? emptyExerciseState(exerciseId)

const replaceExercise = (
  exercises: readonly ExerciseState[],
  next: ExerciseState
): readonly ExerciseState[] => {
  const exists = exercises.some((entry) => entry.exerciseId === next.exerciseId)
  return exists
    ? exercises.map((entry) => (entry.exerciseId === next.exerciseId ? next : entry))
    : [...exercises, next]
}

const withExercise = (state: AppState, next: ExerciseState): AppState => ({
  ...state,
  exercises: replaceExercise(state.exercises, next),
})

const findOrCreateLecture = (state: AppState, lectureId: LectureId): LectureState =>
  state.lectures.find((entry) => entry.lectureId === lectureId) ?? emptyLectureState(lectureId)

const replaceLecture = (
  lectures: readonly LectureState[],
  next: LectureState
): readonly LectureState[] => {
  const exists = lectures.some((entry) => entry.lectureId === next.lectureId)
  return exists
    ? lectures.map((entry) => (entry.lectureId === next.lectureId ? next : entry))
    : [...lectures, next]
}

const withLecture = (state: AppState, next: LectureState): AppState => ({
  ...state,
  lectures: replaceLecture(state.lectures, next),
})

const previousPlayback = (playback: SignedPlaybackState): SignedPlaybackResponse | null => {
  switch (playback.status) {
    case 'idle':
      return null
    case 'loading':
    case 'error':
      return playback.previous
    case 'ready':
      return playback.playback
    default:
      return assertNever(playback)
  }
}

const upsertQuizAnswer = (
  answers: readonly LectureQuizChoice[],
  questionId: string,
  selectedOptionId: string
): readonly LectureQuizChoice[] => {
  const exists = answers.some((entry) => entry.questionId === questionId)
  return exists
    ? answers.map((entry) =>
        entry.questionId === questionId ? { questionId, selectedOptionId } : entry
      )
    : [...answers, { questionId, selectedOptionId }]
}

const appendHistory = (
  history: readonly Attempt[],
  previous: Attempt | null,
  currentId: Attempt['id']
): readonly Attempt[] => {
  if (previous === null || previous.id === currentId) return history
  if (history.some((item) => item.id === previous.id)) return history
  return [...history, previous]
}

const appendGradeFromAttempt = (grades: readonly Grade[], attempt: Attempt): readonly Grade[] =>
  attempt.state.status === 'graded'
    ? [...grades, { exerciseId: attempt.state.exerciseId, outcome: attempt.state.outcome }]
    : grades

const mergeAlerts = (existing: readonly Alert[], incoming: readonly Alert[]): readonly Alert[] => {
  const byId = new Map(incoming.map((alert) => [alert.id, alert] as const))
  const updated = existing.map((alert) => byId.get(alert.id) ?? alert)
  const knownIds = new Set(existing.map((alert) => alert.id))
  const added = incoming.filter((alert) => !knownIds.has(alert.id))
  return [...updated, ...added]
}

const replaceAttemptAlerts = (attempt: Attempt, alerts: readonly Alert[]): Attempt => {
  switch (attempt.state.status) {
    case 'not_started':
      return attempt
    case 'running':
    case 'submitted':
    case 'graded':
    case 'abandoned':
      return {
        ...attempt,
        state: {
          ...attempt.state,
          alerts,
        },
      }
    default:
      return assertNever(attempt.state)
  }
}

const withoutPendingAlert = (
  pending: readonly PendingAlertAction[],
  alertId: AlertId
): readonly PendingAlertAction[] => pending.filter((entry) => entry.alertId !== alertId)

const isAlertPending = (pending: readonly PendingAlertAction[], alertId: AlertId): boolean =>
  pending.some((entry) => entry.alertId === alertId)

const stakeholderSender = (rawId: string, name: string, role: string): Sender => {
  const parsed = parseStakeholderId(rawId)
  return parsed.kind === 'ok'
    ? { kind: 'stakeholder', id: parsed.value, name, role }
    : { kind: 'system' }
}

const SYSTEM_SENDER: Sender = { kind: 'system' }
const TAYLOR_BROOKS: Sender = stakeholderSender('taylor-brooks', 'Taylor Brooks', 'Support Lead')
const MORGAN_DIAZ: Sender = stakeholderSender('morgan-diaz', 'Morgan Diaz', 'SRE Team Lead')
const ALEX_CHEN: Sender = stakeholderSender('alex-chen', 'Alex Chen', 'Software Engineer')

type RoomConditionContext = {
  readonly hasStatusUpdate: boolean
  readonly symptomCleared: boolean
}

type TimedStakeholderBeat = {
  readonly id: string
  readonly atMs: number
  readonly sender: Sender
  readonly body: string
  readonly condition: (context: RoomConditionContext) => boolean
}

export const SCRIPTED_STAKEHOLDER_BEATS: readonly TimedStakeholderBeat[] = [
  {
    id: 'room-opened',
    atMs: 0,
    sender: SYSTEM_SENDER,
    body: 'Incident room opened. Share updates with stakeholders and publish structured status-page updates as you investigate.',
    condition: () => true,
  },
  {
    id: 'support-first-report',
    atMs: 0,
    sender: TAYLOR_BROOKS,
    body: 'Customers are starting to report errors in support tickets. Are you seeing impact on your side?',
    condition: () => true,
  },
  {
    id: 'lead-initial-check',
    atMs: 60_000,
    sender: MORGAN_DIAZ,
    body: 'I am following along in the room. Once you confirm the impact, please publish an investigating update to the status page.',
    condition: ({ hasStatusUpdate, symptomCleared }) => !hasStatusUpdate && !symptomCleared,
  },
  {
    id: 'support-nudge-1',
    atMs: 120_000,
    sender: TAYLOR_BROOKS,
    body: 'Support tickets are picking up and we still do not have a status-page update to share with customers. Could you post an investigating update soon?',
    condition: ({ hasStatusUpdate, symptomCleared }) => !hasStatusUpdate && !symptomCleared,
  },
  {
    id: 'support-nudge-2',
    atMs: 240_000,
    sender: TAYLOR_BROOKS,
    body: 'Checking back in — customers are asking whether we know about the issue. Even a brief investigating note on the status page helps us respond.',
    condition: ({ hasStatusUpdate, symptomCleared }) => !hasStatusUpdate && !symptomCleared,
  },
]

const buildScriptedMessage = (
  attemptId: Attempt['id'],
  beatId: string,
  at: number,
  sender: Sender,
  body: string
): readonly Message[] => {
  const parsed = parseMessageId(`scripted-${attemptId}-${beatId}`)
  return parsed.kind === 'ok' ? [{ id: parsed.value, at, sender, body }] : []
}

const appendScriptedBeat = (
  room: ExerciseRoomState,
  attemptId: Attempt['id'],
  beatId: string,
  at: number,
  sender: Sender,
  body: string
): ExerciseRoomState => {
  if (room.firedBeatIds.includes(beatId)) return room
  return {
    ...room,
    scriptedMessages: [
      ...room.scriptedMessages,
      ...buildScriptedMessage(attemptId, beatId, at, sender, body),
    ],
    firedBeatIds: [...room.firedBeatIds, beatId],
  }
}

const attemptHasStatusUpdate = (attempt: Attempt): boolean =>
  attempt.state.status !== 'not_started' &&
  attempt.state.messages.some((message) => message.statusUpdate !== undefined)

const attemptHasResolvedStatus = (attempt: Attempt): boolean =>
  attempt.state.status !== 'not_started' &&
  attempt.state.messages.some((message) => message.statusUpdate?.status === 'resolved')

const mergeMessages = (
  existing: readonly Message[],
  incoming: readonly Message[]
): readonly Message[] => {
  const byId = new Map(incoming.map((message) => [message.id, message] as const))
  const updated = existing.map((message) => byId.get(message.id) ?? message)
  const knownIds = new Set(existing.map((message) => message.id))
  const added = incoming.filter((message) => !knownIds.has(message.id))
  return [...updated, ...added]
}

const replaceAttemptMessages = (attempt: Attempt, messages: readonly Message[]): Attempt => {
  switch (attempt.state.status) {
    case 'not_started':
      return attempt
    case 'running':
    case 'submitted':
    case 'graded':
    case 'abandoned':
      return {
        ...attempt,
        state: {
          ...attempt.state,
          messages,
        },
      }
    default:
      return assertNever(attempt.state)
  }
}

const stakeholdersActiveForAttempt = (attempt: Attempt, stakeholdersEnabled: boolean): boolean =>
  areStakeholdersActive(attempt.state.policy.pressure, stakeholdersEnabled)

const evaluateTimedBeats = (
  attempt: Attempt,
  room: ExerciseRoomState,
  pause: PauseState,
  stakeholdersEnabled: boolean,
  at: number
): ExerciseRoomState => {
  if (
    attempt.state.status !== 'running' ||
    pause.status === 'paused' ||
    !stakeholdersActiveForAttempt(attempt, stakeholdersEnabled)
  ) {
    return room
  }
  const activeElapsedMs = Math.max(0, at - attempt.state.startedAt - pause.totalPausedMs)
  const context: RoomConditionContext = {
    hasStatusUpdate: attemptHasStatusUpdate(attempt),
    symptomCleared: room.symptomCleared,
  }
  return SCRIPTED_STAKEHOLDER_BEATS.reduce((current, beat) => {
    if (beat.atMs > activeElapsedMs || !beat.condition(context)) return current
    const beatAt =
      attempt.state.status === 'running'
        ? attempt.state.startedAt + pause.totalPausedMs + beat.atMs
        : at
    return appendScriptedBeat(current, attempt.id, beat.id, beatAt, beat.sender, beat.body)
  }, room)
}

const nextRoomTickEffect = (
  exerciseId: ExerciseId,
  attempt: Attempt,
  pause: PauseState,
  room: ExerciseRoomState,
  stakeholdersEnabled: boolean,
  at: number
): AppEffect => {
  if (
    attempt.state.status !== 'running' ||
    pause.status === 'paused' ||
    !stakeholdersActiveForAttempt(attempt, stakeholdersEnabled)
  ) {
    return { type: 'cancel_room_tick', exerciseId }
  }
  const context: RoomConditionContext = {
    hasStatusUpdate: attemptHasStatusUpdate(attempt),
    symptomCleared: room.symptomCleared,
  }
  const remaining = SCRIPTED_STAKEHOLDER_BEATS.filter(
    (beat) => !room.firedBeatIds.includes(beat.id) && beat.condition(context)
  )
  const earliest = remaining.reduce<TimedStakeholderBeat | null>(
    (best, candidate) => (best === null || candidate.atMs < best.atMs ? candidate : best),
    null
  )
  if (earliest === null) {
    return { type: 'cancel_room_tick', exerciseId }
  }
  const activeElapsedMs = Math.max(0, at - attempt.state.startedAt - pause.totalPausedMs)
  return {
    type: 'schedule_room_tick',
    exerciseId,
    attemptId: attempt.id,
    delayMs: Math.max(0, earliest.atMs - activeElapsedMs),
    fireAt: attempt.state.startedAt + pause.totalPausedMs + earliest.atMs,
  }
}

const evaluateMessageReaction = (
  attempt: Attempt,
  room: ExerciseRoomState,
  stakeholdersEnabled: boolean,
  message: Message
): ExerciseRoomState => {
  if (
    message.sender.kind !== 'learner' ||
    !stakeholdersActiveForAttempt(attempt, stakeholdersEnabled)
  ) {
    return room
  }
  if (message.statusUpdate === undefined) {
    return attemptHasStatusUpdate(attempt)
      ? room
      : appendScriptedBeat(
          room,
          attempt.id,
          'reply-ack-no-status',
          message.at,
          MORGAN_DIAZ,
          'Thanks for the update in the room. Remember to publish a status-page update when you are ready so customers see it too.'
        )
  }

  switch (message.statusUpdate.status) {
    case 'investigating':
      return appendScriptedBeat(
        room,
        attempt.id,
        'status-ack-investigating',
        message.at,
        TAYLOR_BROOKS,
        'Thanks for posting the investigating update. Support now has a link to share with customers while you narrow down the cause.'
      )
    case 'identified':
      return appendScriptedBeat(
        room,
        attempt.id,
        'status-ack-identified',
        message.at,
        MORGAN_DIAZ,
        'Good call publishing identified. Focus on mitigating customer impact next and keep the room posted.'
      )
    case 'monitoring':
      return appendScriptedBeat(
        room,
        attempt.id,
        'status-ack-monitoring',
        message.at,
        MORGAN_DIAZ,
        'Monitoring update noted. Keep an eye on the symptom checks and alerts before calling all-clear.'
      )
    case 'resolved':
      return room.symptomCleared
        ? appendScriptedBeat(
            room,
            attempt.id,
            'status-ack-resolved',
            message.at,
            TAYLOR_BROOKS,
            'Status page is green and support tickets are tapering off. Thanks for steady communication throughout the incident.'
          )
        : appendScriptedBeat(
            room,
            attempt.id,
            'status-resolved-early',
            message.at,
            MORGAN_DIAZ,
            'Hold on — the lab checks still show the symptom active. Keep investigating and post another update once the symptom has cleared.'
          )
    default:
      return assertNever(message.statusUpdate.status)
  }
}

const evaluateSymptomClearedReaction = (
  attempt: Attempt,
  room: ExerciseRoomState,
  stakeholdersEnabled: boolean,
  at: number
): ExerciseRoomState => {
  if (!stakeholdersActiveForAttempt(attempt, stakeholdersEnabled)) return room
  const withSystem = appendScriptedBeat(
    room,
    attempt.id,
    'system-symptom-cleared',
    at,
    SYSTEM_SENDER,
    'Lab symptom checks report all symptoms cleared.'
  )
  const coworkerBody = attemptHasResolvedStatus(attempt)
    ? 'Confirmed on my side too — the customer-facing symptom is clear and the status page is up to date.'
    : 'Looks like the customer-facing symptom just cleared on my end too. Ready to help verify once you post a resolved status-page update.'
  return appendScriptedBeat(
    withSystem,
    attempt.id,
    'coworker-symptom-cleared',
    at,
    ALEX_CHEN,
    coworkerBody
  )
}

const previousAttemptForStart = (exercise: ExerciseState): Attempt | null => {
  switch (exercise.phase.status) {
    case 'idle':
      return null
    case 'starting':
    case 'loading':
      return exercise.phase.previous
    case 'active':
    case 'restarting':
    case 'submitting':
      return exercise.phase.attempt
    default:
      return assertNever(exercise.phase)
  }
}

const restoreAfterFailedRequest = (exercise: ExerciseState): ExerciseState['phase'] => {
  switch (exercise.phase.status) {
    case 'idle':
      return { status: 'idle' }
    case 'starting':
    case 'loading':
      return exercise.phase.previous === null
        ? { status: 'idle' }
        : { status: 'active', attempt: exercise.phase.previous, pause: runningPause() }
    case 'active':
    case 'restarting':
    case 'submitting':
      return { status: 'active', attempt: exercise.phase.attempt, pause: exercise.phase.pause }
    default:
      return assertNever(exercise.phase)
  }
}

export const REMATCH_FROM_ACT = 2
export const PREVENTION_FROM_ACT = 3

export const BLAME_PHRASES: readonly string[] = [
  'should have',
  'failed to',
  'forgot',
  'careless',
  'human error',
]

const filled = (text: string): boolean => text.trim().length > 0

const postmortemSectionText = (
  draft: PostmortemDraft
): readonly (readonly [PostmortemSection, string])[] => [
  ['summary', draft.summary],
  ['impact', draft.impact],
  ['timeline', draft.timeline.map((entry) => entry.description).join('\n')],
  ['contributingFactors', draft.contributingFactors.join('\n')],
  ['actionItems', draft.actionItems.join('\n')],
  ['handoffNote', draft.handoffNote],
]

export const findBlameLanguage = (draft: PostmortemDraft): readonly BlameFinding[] =>
  postmortemSectionText(draft).flatMap(([section, text]) =>
    BLAME_PHRASES.filter((phrase) => text.toLowerCase().includes(phrase)).map((phrase) => ({
      section,
      phrase,
    }))
  )

export const findAttemptById = (exercise: ExerciseState, attemptId: AttemptId): Attempt | null => {
  const current = previousAttemptForStart(exercise)
  return current?.id === attemptId
    ? current
    : (exercise.history.find((attempt) => attempt.id === attemptId) ?? null)
}

const postmortemSubmission = (
  draft: PostmortemDraft,
  startedAt: number,
  commitSha: string | undefined
): PostmortemSubmission => ({
  summary: draft.summary.trim(),
  impact: draft.impact.trim(),
  timeline: draft.timeline
    .filter((entry) => filled(entry.description))
    .map((entry) => ({
      at: startedAt + entry.minutesIn * 60_000,
      description: entry.description.trim(),
    })),
  contributingFactors: draft.contributingFactors.filter(filled).map((factor) => factor.trim()),
  actionItems: draft.actionItems.filter(filled).map((item) => ({ description: item.trim() })),
  ...(commitSha === undefined ? {} : { commitSha }),
})

const typedCommitSha = (draft: PostmortemDraft): string => draft.commitSha.trim().toLowerCase()

const debriefProblem = (message: string): ApiError => ({ code: 'bad_request', message })

const withDebrief = (state: AppState, exercise: ExerciseState, debrief: DebriefState): AppState =>
  withExercise(state, { ...exercise, debrief })

const requestAccountAction = (
  state: AppState,
  action: AccountAction,
  effect: AppEffect
): UpdateResult =>
  state.session.status === 'signed_in' && state.session.action.status !== 'pending'
    ? {
        state: { ...state, session: { ...state.session, action: { status: 'pending', action } } },
        effects: [effect],
      }
    : noEffects(state)

export const update = (state: AppState, event: AppEvent): UpdateResult => {
  switch (event.type) {
    case 'session_requested': {
      switch (state.session.status) {
        case 'loading':
        case 'signed_in':
          return noEffects(state)
        case 'anonymous':
        case 'error':
          return {
            state: { ...state, session: { status: 'loading' } },
            effects: [{ type: 'api_load_session' }],
          }
        default:
          return assertNever(state.session)
      }
    }

    case 'session_loaded':
      return withSave({
        ...state,
        session: {
          status: 'signed_in',
          learner: event.learner,
          github: event.github,
          action: { status: 'idle' },
        },
        grades: event.grades,
      })

    case 'session_absent':
      return noEffects({ ...state, session: { status: 'anonymous' } })

    case 'session_failed':
      return noEffects({
        ...state,
        session: { status: 'error', error: event.error },
      })

    case 'session_error_dismissed':
      return state.session.status === 'error'
        ? noEffects({ ...state, session: { status: 'anonymous' } })
        : noEffects(state)

    case 'sign_out_requested':
      return requestAccountAction(
        state,
        event.scope === 'all_devices' ? 'sign_out_all' : 'sign_out',
        { type: 'api_sign_out', scope: event.scope }
      )

    case 'account_delete_requested':
      return state.session.status === 'signed_in' &&
        event.confirmLogin === state.session.github.login
        ? requestAccountAction(state, 'delete_account', {
            type: 'api_delete_account',
            confirmLogin: event.confirmLogin,
          })
        : noEffects(state)

    case 'account_action_failed':
      return state.session.status === 'signed_in' && state.session.action.status === 'pending'
        ? noEffects({
            ...state,
            session: {
              ...state.session,
              action: {
                status: 'failed',
                action: state.session.action.action,
                error: event.error,
              },
            },
          })
        : noEffects(state)

    case 'account_action_error_dismissed':
      return state.session.status === 'signed_in' && state.session.action.status === 'failed'
        ? noEffects({ ...state, session: { ...state.session, action: { status: 'idle' } } })
        : noEffects(state)

    case 'session_ended':
      return {
        state: { ...initialAppState(), storage: state.storage },
        effects: [{ type: 'storage_clear' }],
      }

    case 'attempt_start_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const canStart =
        exercise.phase.status === 'idle' ||
        (exercise.phase.status === 'active' &&
          (exercise.phase.attempt.state.status === 'graded' ||
            exercise.phase.attempt.state.status === 'abandoned'))
      if (!canStart) return noEffects(state)

      const previous = exercise.phase.status === 'active' ? exercise.phase.attempt : null
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'starting', previous },
        lastError: null,
      }
      const request: StartAttemptRequest =
        exercise.clockPreference === 'untimed'
          ? { mode: 'start', clockMode: 'untimed' }
          : { mode: 'start' }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_start_attempt',
            exerciseId: event.exerciseId,
            request,
          },
        ],
      }
    }

    case 'attempt_restart_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
        return noEffects(state)
      }
      const pressure = exercise.phase.attempt.state.policy.pressure
      const request: StartAttemptRequest =
        pressure === 'practice'
          ? event.variantChoice === undefined
            ? { mode: 'restart' }
            : { mode: 'restart', variantChoice: event.variantChoice }
          : { mode: 'restart', variantChoice: 'new', clockMode: exercise.clockPreference }
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          status: 'restarting',
          attempt: exercise.phase.attempt,
          pause: exercise.phase.pause,
        },
        lastError: null,
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_start_attempt',
            exerciseId: event.exerciseId,
            request,
          },
        ],
      }
    }

    case 'attempt_started': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const previous = previousAttemptForStart(exercise)
      const pause = runningPause()
      const room =
        event.attempt.state.status === 'running'
          ? evaluateTimedBeats(
              event.attempt,
              emptyRoomState(),
              pause,
              exercise.stakeholdersEnabled,
              event.attempt.state.startedAt
            )
          : emptyRoomState()
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'active', attempt: event.attempt, pause },
        history: appendHistory(exercise.history, previous, event.attempt.id),
        hintsRevealed: 0,
        lastError: null,
        alerts: emptyAlertsState(),
        room,
      }
      const tickEffect =
        event.attempt.state.status === 'running'
          ? nextRoomTickEffect(
              event.exerciseId,
              event.attempt,
              pause,
              room,
              exercise.stakeholdersEnabled,
              event.attempt.state.startedAt
            )
          : ({ type: 'cancel_room_tick', exerciseId: event.exerciseId } as const)
      return withSave(withExercise(state, nextExercise), [tickEffect])
    }

    case 'attempt_load_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'idle' && exercise.phase.status !== 'active') {
        return noEffects(state)
      }
      const previous = exercise.phase.status === 'active' ? exercise.phase.attempt : null
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'loading', attemptId: event.attemptId, previous },
        lastError: null,
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_get_attempt',
            exerciseId: event.exerciseId,
            attemptId: event.attemptId,
          },
        ],
      }
    }

    case 'attempt_loaded': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const pause = runningPause()
      const room =
        event.attempt.state.status === 'running'
          ? evaluateTimedBeats(
              event.attempt,
              emptyRoomState(),
              pause,
              exercise.stakeholdersEnabled,
              event.attempt.state.startedAt
            )
          : emptyRoomState()
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'active', attempt: event.attempt, pause },
        hintsRevealed: 0,
        lastError: null,
        alerts: emptyAlertsState(),
        room,
        debrief: debriefForAttempt(exercise.debrief, event.attempt),
      }
      const tickEffect =
        event.attempt.state.status === 'running'
          ? nextRoomTickEffect(
              event.exerciseId,
              event.attempt,
              pause,
              room,
              exercise.stakeholdersEnabled,
              event.attempt.state.startedAt
            )
          : ({ type: 'cancel_room_tick', exerciseId: event.exerciseId } as const)
      return withSave(withExercise(state, nextExercise), [tickEffect])
    }

    case 'attempt_submit_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          status: 'submitting',
          attempt: exercise.phase.attempt,
          pause: exercise.phase.pause,
        },
        lastError: null,
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_submit_attempt',
            exerciseId: event.exerciseId,
            attemptId: exercise.phase.attempt.id,
            request: { note: exercise.draftNote },
          },
        ],
      }
    }

    case 'attempt_submitted': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'active', attempt: event.attempt, pause: runningPause() },
        lastError: null,
        alerts: emptyAlertsState(),
        room: {
          ...exercise.room,
          post: { status: 'idle' },
          error: null,
        },
        debrief: debriefForAttempt(exercise.debrief, event.attempt),
      }
      const nextState: AppState = {
        ...withExercise(state, nextExercise),
        grades: appendGradeFromAttempt(state.grades, event.attempt),
      }
      return withSave(nextState, [{ type: 'cancel_room_tick', exerciseId: event.exerciseId }])
    }

    case 'attempt_request_failed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: restoreAfterFailedRequest(exercise),
        lastError: { source: 'api', error: event.error },
      }
      return noEffects(withExercise(state, nextExercise))
    }

    case 'attempt_domain_event': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active') return noEffects(state)

      const transitioned = transition(exercise.phase.attempt.state, event.event)
      if (transitioned.kind === 'err') {
        const failedExercise: ExerciseState = {
          ...exercise,
          lastError: { source: 'transition', error: transitioned.error },
        }
        return noEffects(withExercise(state, failedExercise))
      }

      const nextAttempt: Attempt = {
        id: exercise.phase.attempt.id,
        state: transitioned.value,
      }
      const nextPause: PauseState =
        nextAttempt.state.status === 'running' ? exercise.phase.pause : runningPause()
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: { status: 'active', attempt: nextAttempt, pause: nextPause },
        lastError: null,
        debrief: debriefForAttempt(exercise.debrief, nextAttempt),
      }
      const nextState: AppState = {
        ...withExercise(state, nextExercise),
        grades: appendGradeFromAttempt(state.grades, nextAttempt),
      }
      const cancelEffect: readonly AppEffect[] =
        nextAttempt.state.status === 'running'
          ? []
          : [{ type: 'cancel_room_tick', exerciseId: event.exerciseId }]
      return withSave(nextState, cancelEffect)
    }

    case 'attempt_paused': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.state.status !== 'running' ||
        exercise.phase.attempt.state.policy.pressure !== 'practice' ||
        exercise.phase.pause.status === 'paused'
      ) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          ...exercise.phase,
          pause: {
            status: 'paused',
            pausedAt: event.at,
            totalPausedMs: exercise.phase.pause.totalPausedMs,
          },
        },
      }
      return withSave(withExercise(state, nextExercise), [
        { type: 'cancel_room_tick', exerciseId: event.exerciseId },
      ])
    }

    case 'attempt_resumed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.pause.status !== 'paused') {
        return noEffects(state)
      }
      const pausedDuration = Math.max(0, event.at - exercise.phase.pause.pausedAt)
      const nextPause = runningPause(exercise.phase.pause.totalPausedMs + pausedDuration)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          ...exercise.phase,
          pause: nextPause,
        },
      }
      const tickEffect = nextRoomTickEffect(
        event.exerciseId,
        exercise.phase.attempt,
        nextPause,
        exercise.room,
        exercise.stakeholdersEnabled,
        event.at
      )
      return withSave(withExercise(state, nextExercise), [tickEffect])
    }

    case 'draft_note_changed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.draftNote === event.note) return noEffects(state)
      return withSave(withExercise(state, { ...exercise, draftNote: event.note }))
    }

    case 'clock_preference_changed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.clockPreference === event.preference) return noEffects(state)
      return withSave(withExercise(state, { ...exercise, clockPreference: event.preference }))
    }

    case 'hint_revealed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active') return noEffects(state)
      const revealed = revealNextHint(
        exercise.phase.attempt.state,
        exercise.hintsRevealed,
        event.totalHints
      )
      if (revealed.kind === 'err') return noEffects(state)
      return withSave(withExercise(state, { ...exercise, hintsRevealed: revealed.value }))
    }

    case 'stakeholders_toggled': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status === 'active' &&
        exercise.phase.attempt.state.policy.pressure !== 'practice'
      ) {
        return noEffects(state)
      }
      if (exercise.stakeholdersEnabled === event.enabled) return noEffects(state)
      if (exercise.phase.status === 'active' && exercise.phase.attempt.state.status === 'running') {
        const nextRoom = event.enabled
          ? evaluateTimedBeats(
              exercise.phase.attempt,
              exercise.room,
              exercise.phase.pause,
              true,
              event.at
            )
          : exercise.room
        const tickEffect = nextRoomTickEffect(
          event.exerciseId,
          exercise.phase.attempt,
          exercise.phase.pause,
          nextRoom,
          event.enabled,
          event.at
        )
        return withSave(
          withExercise(state, {
            ...exercise,
            stakeholdersEnabled: event.enabled,
            room: nextRoom,
          }),
          [tickEffect]
        )
      }
      return withSave(withExercise(state, { ...exercise, stakeholdersEnabled: event.enabled }))
    }

    case 'paging_window_changed': {
      const validated = validatePagingWindow(event.pagingWindow)
      if (validated.kind === 'err') return noEffects(state)
      const nextWindow = validated.value
      if (
        state.pagingWindow.enabled === nextWindow.enabled &&
        state.pagingWindow.timeZone === nextWindow.timeZone &&
        state.pagingWindow.startHour === nextWindow.startHour &&
        state.pagingWindow.endHour === nextWindow.endHour
      ) {
        return noEffects(state)
      }
      return withSave({ ...state, pagingWindow: nextWindow })
    }

    case 'exercise_error_dismissed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.lastError === null) return noEffects(state)
      return noEffects(withExercise(state, { ...exercise, lastError: null }))
    }

    case 'alerts_load_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.state.status === 'not_started' ||
        exercise.alerts.sync.status === 'loading'
      ) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          sync: { status: 'loading' },
          error: null,
        },
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_list_alerts',
            exerciseId: event.exerciseId,
            attemptId: exercise.phase.attempt.id,
          },
        ],
      }
    }

    case 'alerts_loaded': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.id !== event.attemptId ||
        exercise.phase.attempt.state.status === 'not_started'
      ) {
        return noEffects(state)
      }
      const merged = mergeAlerts(exercise.phase.attempt.state.alerts, event.alerts)
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          ...exercise.phase,
          attempt: replaceAttemptAlerts(exercise.phase.attempt, merged),
        },
        alerts: {
          ...exercise.alerts,
          sync: { status: 'idle' },
          error: null,
        },
      }
      return withSave(withExercise(state, nextExercise))
    }

    case 'alerts_load_failed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.id !== event.attemptId) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          sync: { status: 'idle' },
          error: event.error,
        },
      }
      return noEffects(withExercise(state, nextExercise))
    }

    case 'alert_ack_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
        return noEffects(state)
      }
      const target = exercise.phase.attempt.state.alerts.find((alert) => alert.id === event.alertId)
      if (
        target === undefined ||
        target.status !== 'firing' ||
        isAlertPending(exercise.alerts.pendingActions, event.alertId)
      ) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          pendingActions: [
            ...exercise.alerts.pendingActions,
            { alertId: event.alertId, kind: 'ack' },
          ],
          error: null,
        },
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_acknowledge_alert',
            exerciseId: event.exerciseId,
            attemptId: exercise.phase.attempt.id,
            alertId: event.alertId,
          },
        ],
      }
    }

    case 'alert_silence_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.state.status !== 'running') {
        return noEffects(state)
      }
      const target = exercise.phase.attempt.state.alerts.find((alert) => alert.id === event.alertId)
      if (
        target === undefined ||
        target.status === 'resolved' ||
        isAlertPending(exercise.alerts.pendingActions, event.alertId)
      ) {
        return noEffects(state)
      }
      const trimmedReason = event.reason.trim()
      if (
        !Number.isInteger(event.durationMs) ||
        event.durationMs <= 0 ||
        trimmedReason.length === 0
      ) {
        return noEffects(
          withExercise(state, {
            ...exercise,
            alerts: {
              ...exercise.alerts,
              error: {
                code: 'bad_request',
                message: 'Silence requires a positive duration and a reason.',
              },
            },
          })
        )
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          pendingActions: [
            ...exercise.alerts.pendingActions,
            { alertId: event.alertId, kind: 'silence' },
          ],
          error: null,
        },
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_silence_alert',
            exerciseId: event.exerciseId,
            attemptId: exercise.phase.attempt.id,
            alertId: event.alertId,
            request: { durationMs: event.durationMs, reason: trimmedReason },
          },
        ],
      }
    }

    case 'alert_acknowledged':
    case 'alert_silenced': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.id !== event.attemptId ||
        exercise.phase.attempt.state.status === 'not_started'
      ) {
        return noEffects(state)
      }
      const merged = mergeAlerts(exercise.phase.attempt.state.alerts, [event.alert])
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          ...exercise.phase,
          attempt: replaceAttemptAlerts(exercise.phase.attempt, merged),
        },
        alerts: {
          ...exercise.alerts,
          pendingActions: withoutPendingAlert(exercise.alerts.pendingActions, event.alert.id),
          error: null,
        },
      }
      return withSave(withExercise(state, nextExercise))
    }

    case 'alert_action_failed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.id !== event.attemptId) {
        return noEffects(state)
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        alerts: {
          ...exercise.alerts,
          pendingActions: withoutPendingAlert(exercise.alerts.pendingActions, event.alertId),
          error: event.error,
        },
      }
      return noEffects(withExercise(state, nextExercise))
    }

    case 'alerts_error_dismissed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.alerts.error === null) return noEffects(state)
      return noEffects(
        withExercise(state, {
          ...exercise,
          alerts: { ...exercise.alerts, error: null },
        })
      )
    }

    case 'room_message_post_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.state.status !== 'running' ||
        exercise.room.post.status === 'posting'
      ) {
        return noEffects(state)
      }
      const trimmedBody = event.body.trim()
      if (trimmedBody.length === 0) {
        return noEffects(
          withExercise(state, {
            ...exercise,
            room: {
              ...exercise.room,
              error: {
                code: 'bad_request',
                message: 'Enter a message before posting to the incident room.',
              },
            },
          })
        )
      }
      const nextExercise: ExerciseState = {
        ...exercise,
        room: {
          ...exercise.room,
          post: { status: 'posting' },
          error: null,
        },
      }
      return {
        state: withExercise(state, nextExercise),
        effects: [
          {
            type: 'api_post_room_message',
            exerciseId: event.exerciseId,
            attemptId: exercise.phase.attempt.id,
            request:
              event.statusUpdate === undefined
                ? { body: trimmedBody }
                : { body: trimmedBody, statusUpdate: event.statusUpdate },
          },
        ],
      }
    }

    case 'room_message_posted': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.id !== event.attemptId ||
        exercise.phase.attempt.state.status === 'not_started'
      ) {
        return noEffects(state)
      }
      const mergedMessages = mergeMessages(exercise.phase.attempt.state.messages, [event.message])
      const nextAttempt = replaceAttemptMessages(exercise.phase.attempt, mergedMessages)
      const reactedRoom = evaluateMessageReaction(
        nextAttempt,
        {
          ...exercise.room,
          post: { status: 'idle' },
          error: null,
        },
        exercise.stakeholdersEnabled,
        event.message
      )
      const nextExercise: ExerciseState = {
        ...exercise,
        phase: {
          ...exercise.phase,
          attempt: nextAttempt,
        },
        room: reactedRoom,
      }
      const tickEffect = nextRoomTickEffect(
        event.exerciseId,
        nextAttempt,
        exercise.phase.pause,
        reactedRoom,
        exercise.stakeholdersEnabled,
        event.message.at
      )
      return withSave(withExercise(state, nextExercise), [tickEffect])
    }

    case 'room_message_post_failed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.phase.status !== 'active' || exercise.phase.attempt.id !== event.attemptId) {
        return noEffects(state)
      }
      return noEffects(
        withExercise(state, {
          ...exercise,
          room: {
            ...exercise.room,
            post: { status: 'idle' },
            error: event.error,
          },
        })
      )
    }

    case 'room_error_dismissed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (exercise.room.error === null) return noEffects(state)
      return noEffects(
        withExercise(state, {
          ...exercise,
          room: { ...exercise.room, error: null },
        })
      )
    }

    case 'room_timeline_advanced': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.id !== event.attemptId ||
        exercise.phase.attempt.state.status !== 'running' ||
        exercise.phase.pause.status === 'paused'
      ) {
        return noEffects(state)
      }
      const nextRoom = evaluateTimedBeats(
        exercise.phase.attempt,
        exercise.room,
        exercise.phase.pause,
        exercise.stakeholdersEnabled,
        event.at
      )
      const tickEffect = nextRoomTickEffect(
        event.exerciseId,
        exercise.phase.attempt,
        exercise.phase.pause,
        nextRoom,
        exercise.stakeholdersEnabled,
        event.at
      )
      if (nextRoom === exercise.room) {
        return { state, effects: [tickEffect] }
      }
      return withSave(withExercise(state, { ...exercise, room: nextRoom }), [tickEffect])
    }

    case 'room_symptom_changed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      if (
        exercise.phase.status !== 'active' ||
        exercise.phase.attempt.id !== event.attemptId ||
        exercise.phase.attempt.state.status !== 'running' ||
        exercise.room.symptomCleared === event.cleared
      ) {
        return noEffects(state)
      }
      const updatedRoom: ExerciseRoomState = {
        ...exercise.room,
        symptomCleared: event.cleared,
      }
      const nextRoom = event.cleared
        ? evaluateSymptomClearedReaction(
            exercise.phase.attempt,
            updatedRoom,
            exercise.stakeholdersEnabled,
            event.at
          )
        : updatedRoom
      const nextExercise: ExerciseState = {
        ...exercise,
        room: nextRoom,
      }
      const tickEffect = nextRoomTickEffect(
        event.exerciseId,
        exercise.phase.attempt,
        exercise.phase.pause,
        nextRoom,
        exercise.stakeholdersEnabled,
        event.at
      )
      return withSave(withExercise(state, nextExercise), [tickEffect])
    }

    case 'postmortem_draft_changed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage !== 'debrief' || debrief.submit.status === 'submitting') {
        return noEffects(state)
      }
      return withSave(
        withDebrief(state, exercise, {
          ...debrief,
          draft: {
            ...event.draft,
            timeline: event.draft.timeline.map((entry) => ({
              ...entry,
              minutesIn: Number.isFinite(entry.minutesIn)
                ? Math.max(0, Math.floor(entry.minutesIn))
                : 0,
            })),
          },
          result: debrief.result?.outcome === 'passed' ? null : debrief.result,
          error: null,
        })
      )
    }

    case 'postmortem_submit_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage !== 'debrief' || debrief.submit.status === 'submitting') {
        return noEffects(state)
      }
      const typedSha = typedCommitSha(debrief.draft)
      const commitSha = parseWith(CommitShaSchema)(typedSha)
      const problem =
        findBlameLanguage(debrief.draft).length > 0
          ? 'Rewrite the flagged sentences before submitting. A postmortem names conditions, never a person to blame.'
          : typedSha !== '' && commitSha.kind === 'err'
            ? 'A commit SHA is the full 40 or 64 character hash, in hexadecimal.'
            : null
      if (problem !== null) {
        return noEffects(
          withDebrief(state, exercise, { ...debrief, error: debriefProblem(problem) })
        )
      }
      const attempt = findAttemptById(exercise, debrief.attemptId)
      const startedAt =
        attempt !== null && attempt.state.status !== 'not_started' ? attempt.state.startedAt : 0
      return {
        state: withDebrief(state, exercise, {
          ...debrief,
          submit: { status: 'submitting' },
          error: null,
        }),
        effects: [
          {
            type: 'api_submit_postmortem',
            exerciseId: event.exerciseId,
            attemptId: debrief.attemptId,
            request: postmortemSubmission(
              debrief.draft,
              startedAt,
              commitSha.kind === 'ok' ? commitSha.value : undefined
            ),
          },
        ],
      }
    }

    case 'postmortem_checked': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage !== 'debrief' || debrief.attemptId !== event.attemptId) {
        return noEffects(state)
      }
      const commitSha = parseWith(CommitShaSchema)(typedCommitSha(debrief.draft))
      return withSave(
        withDebrief(
          {
            ...state,
            gradeRecords: [
              ...state.gradeRecords,
              {
                component: 'postmortem',
                exerciseId: event.exerciseId,
                outcome: event.result.outcome,
                ...(commitSha.kind === 'ok' ? { commitSha: commitSha.value } : {}),
                gradedBy: 'api',
                gradedAt: event.result.checkedAt,
              },
            ],
          },
          exercise,
          {
            ...debrief,
            submit: { status: 'idle' },
            result: event.result,
            error: null,
          }
        )
      )
    }

    case 'postmortem_review_confirmed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (
        debrief.stage !== 'debrief' ||
        debrief.submit.status === 'submitting' ||
        debrief.result?.outcome !== 'passed'
      ) {
        return noEffects(state)
      }
      const { attemptId } = debrief
      const postmortem = {
        draft: debrief.draft,
        result: debrief.result,
        actionItems: debrief.draft.actionItems
          .filter(filled)
          .map((item) => ({ description: item.trim(), status: 'open' as const })),
      }
      return withSave(
        withDebrief(
          state,
          exercise,
          event.actNumber >= REMATCH_FROM_ACT
            ? {
                stage: 'rematch',
                attemptId,
                postmortem,
                preventionFollows: event.actNumber >= PREVENTION_FROM_ACT,
                draft: { whereAiWasFaster: '', whereAiWasWrong: '' },
                submit: { status: 'idle' },
                error: null,
              }
            : { stage: 'closed', attemptId, postmortem, rematch: null }
        )
      )
    }

    case 'rematch_draft_changed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage !== 'rematch' || debrief.submit.status === 'submitting') {
        return noEffects(state)
      }
      return withSave(
        withDebrief(state, exercise, { ...debrief, draft: event.comparison, error: null })
      )
    }

    case 'rematch_submit_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage !== 'rematch' || debrief.submit.status === 'submitting') {
        return noEffects(state)
      }
      if (!filled(debrief.draft.whereAiWasFaster) || !filled(debrief.draft.whereAiWasWrong)) {
        return noEffects(
          withDebrief(state, exercise, {
            ...debrief,
            error: debriefProblem(
              'Fill in both sides of the comparison. If the assistant was never faster, or never wrong, say so in the box.'
            ),
          })
        )
      }
      return {
        state: withDebrief(state, exercise, {
          ...debrief,
          submit: { status: 'submitting' },
          error: null,
        }),
        effects: [
          {
            type: 'api_submit_rematch',
            exerciseId: event.exerciseId,
            attemptId: debrief.attemptId,
            request: {
              whereAiWasFaster: debrief.draft.whereAiWasFaster.trim(),
              whereAiWasWrong: debrief.draft.whereAiWasWrong.trim(),
            },
          },
        ],
      }
    }

    case 'rematch_recorded': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage !== 'rematch' || debrief.attemptId !== event.attemptId) {
        return noEffects(state)
      }
      const { attemptId, postmortem } = debrief
      return withSave(
        withDebrief(
          state,
          exercise,
          debrief.preventionFollows
            ? {
                stage: 'prevention',
                attemptId,
                postmortem,
                rematch: event.record,
                check: { status: 'idle' },
              }
            : { stage: 'closed', attemptId, postmortem, rematch: event.record }
        )
      )
    }

    case 'debrief_request_failed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (
        (debrief.stage !== 'debrief' && debrief.stage !== 'rematch') ||
        debrief.attemptId !== event.attemptId
      ) {
        return noEffects(state)
      }
      return noEffects(
        withDebrief(state, exercise, {
          ...debrief,
          submit: { status: 'idle' },
          error: event.error,
        })
      )
    }

    case 'prevention_status_requested': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage !== 'prevention' || debrief.check.status === 'loading') {
        return noEffects(state)
      }
      return {
        state: withDebrief(state, exercise, {
          ...debrief,
          check: { status: 'loading', previous: knownPrevention(debrief.check) },
        }),
        effects: [{ type: 'api_get_prevention_status', exerciseId: event.exerciseId }],
      }
    }

    case 'prevention_status_loaded': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage !== 'prevention') return noEffects(state)
      return withSave(
        withDebrief(state, exercise, {
          ...debrief,
          check: { status: 'loaded', prevention: event.prevention },
        })
      )
    }

    case 'prevention_status_failed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage !== 'prevention') return noEffects(state)
      return noEffects(
        withDebrief(state, exercise, {
          ...debrief,
          check: {
            status: 'error',
            error: event.error,
            previous: knownPrevention(debrief.check),
          },
        })
      )
    }

    case 'action_item_toggled': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      if (debrief.stage === 'outage' || debrief.stage === 'debrief') return noEffects(state)
      const status = event.done ? 'done' : 'open'
      const target = debrief.postmortem.actionItems[event.index]
      if (target === undefined || target.status === status) return noEffects(state)
      return withSave(
        withDebrief(state, exercise, {
          ...debrief,
          postmortem: {
            ...debrief.postmortem,
            actionItems: debrief.postmortem.actionItems.map((item, index) =>
              index === event.index ? { ...item, status } : item
            ),
          },
        })
      )
    }

    case 'debrief_error_dismissed': {
      const exercise = findOrCreateExercise(state, event.exerciseId)
      const { debrief } = exercise
      switch (debrief.stage) {
        case 'outage':
        case 'closed':
          return noEffects(state)
        case 'debrief':
        case 'rematch':
          return debrief.error === null
            ? noEffects(state)
            : noEffects(withDebrief(state, exercise, { ...debrief, error: null }))
        case 'prevention': {
          if (debrief.check.status !== 'error') return noEffects(state)
          const { previous } = debrief.check
          return noEffects(
            withDebrief(state, exercise, {
              ...debrief,
              check:
                previous === null ? { status: 'idle' } : { status: 'loaded', prevention: previous },
            })
          )
        }
        default:
          return assertNever(debrief)
      }
    }

    case 'video_manifest_requested': {
      if (state.videoManifest.status === 'loading') return noEffects(state)
      return {
        state: { ...state, videoManifest: { status: 'loading' } },
        effects: [{ type: 'api_get_video_manifest' }],
      }
    }

    case 'video_manifest_loaded':
      return noEffects({
        ...state,
        videoManifest: { status: 'ready', entries: event.entries },
      })

    case 'video_manifest_failed':
      return noEffects({
        ...state,
        videoManifest: { status: 'error', error: event.error },
      })

    case 'lecture_playback_requested': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.playback.status === 'loading') return noEffects(state)
      return {
        state: withLecture(state, {
          ...lecture,
          playback: { status: 'loading', previous: previousPlayback(lecture.playback) },
        }),
        effects: [{ type: 'api_sign_playback', lectureId: event.lectureId }],
      }
    }

    case 'lecture_playback_loaded': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      return noEffects(
        withLecture(state, {
          ...lecture,
          playback: { status: 'ready', playback: event.playback },
        })
      )
    }

    case 'lecture_playback_failed': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      return noEffects(
        withLecture(state, {
          ...lecture,
          playback: {
            status: 'error',
            error: event.error,
            previous: previousPlayback(lecture.playback),
          },
        })
      )
    }

    case 'lecture_video_position_changed': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      const normalized = Number.isFinite(event.positionSeconds)
        ? Math.max(0, Math.floor(event.positionSeconds))
        : 0
      if (lecture.positionSeconds === normalized) return noEffects(state)
      return withSave(withLecture(state, { ...lecture, positionSeconds: normalized }))
    }

    case 'lecture_quiz_answer_selected': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.quiz.phase.status === 'submitting') return noEffects(state)
      const nextAnswers = upsertQuizAnswer(lecture.quiz.answers, event.questionId, event.optionId)
      return noEffects(
        withLecture(state, {
          ...lecture,
          quiz: {
            ...lecture.quiz,
            answers: nextAnswers,
            error: null,
          },
        })
      )
    }

    case 'lecture_quiz_submit_requested': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.quiz.phase.status === 'submitting' || lecture.quiz.answers.length === 0) {
        return noEffects(state)
      }
      const lastResult = lecture.quiz.phase.status === 'graded' ? lecture.quiz.phase.result : null
      return {
        state: withLecture(state, {
          ...lecture,
          quiz: {
            ...lecture.quiz,
            phase: { status: 'submitting', lastResult },
            error: null,
          },
        }),
        effects: [
          {
            type: 'api_submit_lecture_quiz',
            lectureId: event.lectureId,
            request: { answers: lecture.quiz.answers },
          },
        ],
      }
    }

    case 'lecture_quiz_submitted': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      return withSave(
        withLecture(
          {
            ...state,
            gradeRecords: [
              ...state.gradeRecords,
              {
                component: 'lecture_quiz',
                lectureId: event.lectureId,
                outcome: event.result.outcome,
                gradedBy: 'api',
                gradedAt: event.result.gradedAt,
              },
            ],
          },
          {
            ...lecture,
            quiz: {
              ...lecture.quiz,
              phase: { status: 'graded', result: event.result },
              error: null,
            },
          }
        )
      )
    }

    case 'lecture_quiz_submit_failed': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      const restoredPhase =
        lecture.quiz.phase.status === 'submitting'
          ? lecture.quiz.phase.lastResult === null
            ? ({ status: 'idle' } as const)
            : ({ status: 'graded', result: lecture.quiz.phase.lastResult } as const)
          : lecture.quiz.phase
      return noEffects(
        withLecture(state, {
          ...lecture,
          quiz: {
            ...lecture.quiz,
            phase: restoredPhase,
            error: event.error,
          },
        })
      )
    }

    case 'lecture_quiz_reset': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.quiz.phase.status === 'submitting') return noEffects(state)
      const hadSavedResult = lecture.quiz.phase.status === 'graded'
      const next = withLecture(state, {
        ...lecture,
        quiz: emptyLectureQuizState(),
      })
      return hadSavedResult ? withSave(next) : noEffects(next)
    }

    case 'lecture_quiz_error_dismissed': {
      const lecture = findOrCreateLecture(state, event.lectureId)
      if (lecture.quiz.error === null) return noEffects(state)
      return noEffects(
        withLecture(state, {
          ...lecture,
          quiz: { ...lecture.quiz, error: null },
        })
      )
    }

    case 'storage_save_failed':
      return noEffects({
        ...state,
        storage: { status: 'save_failed', message: event.message },
      })

    case 'app_reset':
      return {
        state: initialAppState(),
        effects: [{ type: 'storage_clear' }],
      }

    default:
      return assertNever(event)
  }
}

export const replayAppEvents = (initial: AppState, events: readonly AppEvent[]): AppState =>
  events.reduce((state, event) => update(state, event).state, initial)
