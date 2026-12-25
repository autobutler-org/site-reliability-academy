import { DEFAULT_PAGING_WINDOW, validatePagingWindow } from '@sra/domain/attempt'
import {
  AttemptIdSchema,
  AttemptSchema,
  ExerciseIdSchema,
  GradeRecordSchema,
  GradeSchema,
  LearnerSchema,
  LectureIdSchema,
  LectureQuizResultSchema,
  MessageSchema,
  PostmortemCheckResultSchema,
  PreventionStatusSchema,
  RematchRecordSchema,
  RematchSubmissionSchema,
  type Attempt,
  type LectureQuizResult,
  type PreventionStatus,
} from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'
import { parseWith } from '@sra/domain/parse'
import { err, ok, type Result } from '@sra/domain/result'
import { z } from 'zod'

import type {
  AppState,
  DebriefState,
  ExerciseState,
  LectureQuizPhase,
  LectureState,
  PauseState,
  PersistedAppState,
  PersistedDebrief,
  PersistedExercise,
  PersistedLecture,
  PersistenceError,
  PostmortemDraft,
  PreventionCheck,
  SessionState,
} from './types'

export const APP_STATE_KEY = 'sra:app:v1'
export const APP_STATE_VERSION = 3 as const

export const ClockPreferenceSchema = z.enum(['timed', 'untimed'])

export const PauseStateSchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('running'),
      totalPausedMs: z.number().nonnegative(),
    })
    .readonly(),
  z
    .object({
      status: z.literal('paused'),
      pausedAt: z.number(),
      totalPausedMs: z.number().nonnegative(),
    })
    .readonly(),
])

export const PersistedRoomSchema = z
  .object({
    scriptedMessages: z.array(MessageSchema).readonly(),
    firedBeatIds: z.array(z.string().min(1)).readonly(),
    symptomCleared: z.boolean(),
  })
  .readonly()

export const PostmortemDraftSchema = z
  .object({
    summary: z.string(),
    impact: z.string(),
    timeline: z
      .array(z.object({ minutesIn: z.int().nonnegative(), description: z.string() }).readonly())
      .readonly(),
    contributingFactors: z.array(z.string()).readonly(),
    actionItems: z.array(z.string()).readonly(),
    commitSha: z.string(),
    handoffNote: z.string(),
  })
  .readonly()

export const PostmortemRecordSchema = z
  .object({
    draft: PostmortemDraftSchema,
    result: PostmortemCheckResultSchema,
    actionItems: z
      .array(z.object({ description: z.string(), status: z.enum(['open', 'done']) }).readonly())
      .readonly(),
  })
  .readonly()

const debriefLink = { attemptId: AttemptIdSchema }
const debriefRecord = { ...debriefLink, postmortem: PostmortemRecordSchema }

export const PersistedDebriefSchema = z.discriminatedUnion('stage', [
  z.object({ stage: z.literal('outage') }).readonly(),
  z
    .object({
      ...debriefLink,
      stage: z.literal('debrief'),
      draft: PostmortemDraftSchema,
      result: PostmortemCheckResultSchema.nullable(),
    })
    .readonly(),
  z
    .object({
      ...debriefRecord,
      stage: z.literal('rematch'),
      preventionFollows: z.boolean(),
      draft: RematchSubmissionSchema,
    })
    .readonly(),
  z
    .object({
      ...debriefRecord,
      stage: z.literal('prevention'),
      rematch: RematchRecordSchema,
      prevention: PreventionStatusSchema.nullable(),
    })
    .readonly(),
  z
    .object({
      ...debriefRecord,
      stage: z.literal('closed'),
      rematch: RematchRecordSchema.nullable(),
    })
    .readonly(),
])

export const PagingWindowSchema = z
  .object({
    enabled: z.boolean(),
    timeZone: z.string().min(1),
    startHour: z.int().min(0).max(23),
    endHour: z.int().min(1).max(24),
  })
  .refine((value) => value.startHour < value.endHour, {
    message: 'startHour must be before endHour',
    path: ['endHour'],
  })
  .readonly()

export const PersistedExerciseSchema = z
  .object({
    exerciseId: ExerciseIdSchema,
    attempt: AttemptSchema.nullable(),
    history: z.array(AttemptSchema).readonly(),
    draftNote: z.string(),
    clockPreference: ClockPreferenceSchema,
    pause: PauseStateSchema,
    hintsRevealed: z.int().nonnegative().optional(),
    stakeholdersEnabled: z.boolean().optional(),
    room: PersistedRoomSchema.optional(),
    debrief: PersistedDebriefSchema.optional(),
  })
  .readonly()

export const PersistedLectureSchema = z
  .object({
    lectureId: LectureIdSchema,
    positionSeconds: z.int().nonnegative(),
    lastQuizResult: LectureQuizResultSchema.nullable(),
  })
  .readonly()

export const PersistedAppStateSchema = z
  .object({
    version: z.literal(APP_STATE_VERSION),
    learner: LearnerSchema.nullable(),
    grades: z.array(GradeSchema).readonly(),
    exercises: z.array(PersistedExerciseSchema).readonly(),
    lectures: z.array(PersistedLectureSchema).readonly(),
    pagingWindow: PagingWindowSchema.optional(),
    gradeRecords: z.array(GradeRecordSchema).readonly().optional(),
  })
  .readonly()

const VersionEnvelopeSchema = z
  .object({
    version: z.int().nonnegative(),
  })
  .readonly()

export type MigrationStep = {
  readonly fromVersion: number
  readonly toVersion: number
  readonly migrate: (raw: unknown) => Result<unknown, PersistenceError>
}

const SavedV1AttemptSchema = z.looseObject({
  state: z.looseObject({
    alerts: z.array(z.object({ at: z.number(), name: z.string() })).optional(),
    messages: z.array(z.object({ at: z.number(), body: z.string() })).optional(),
  }),
})
type SavedV1Attempt = z.infer<typeof SavedV1AttemptSchema>

const SavedV1AppStateSchema = z.looseObject({
  version: z.literal(1),
  exercises: z.array(
    z.looseObject({
      attempt: SavedV1AttemptSchema.nullable(),
      history: z.array(SavedV1AttemptSchema),
    })
  ),
})

const upgradeV1Attempt = ({ state, ...attempt }: SavedV1Attempt): unknown => ({
  ...attempt,
  state: {
    ...state,
    ...(state.alerts === undefined
      ? {}
      : {
          alerts: state.alerts.map(({ at, name }, index) => ({
            id: `saved-alert-${index + 1}`,
            name,
            labels: { alertname: name },
            annotations: { summary: name, description: '' },
            severity: 'warning',
            status: 'firing',
            source: 'scripted',
            firedAt: at,
          })),
        }),
    ...(state.messages === undefined
      ? {}
      : {
          messages: state.messages.map(({ at, body }, index) => ({
            id: `saved-message-${index + 1}`,
            at,
            sender: { kind: 'learner' },
            body,
          })),
        }),
  },
})

const migrateV1ToV2: MigrationStep = {
  fromVersion: 1,
  toVersion: 2,
  migrate: (raw) => {
    const saved = parseWith(SavedV1AppStateSchema)(raw)
    return saved.kind === 'err'
      ? err({ reason: 'invalid_schema', issues: saved.error })
      : ok({
          ...saved.value,
          version: 2,
          exercises: saved.value.exercises.map((exercise) => ({
            ...exercise,
            attempt: exercise.attempt === null ? null : upgradeV1Attempt(exercise.attempt),
            history: exercise.history.map(upgradeV1Attempt),
          })),
        })
  },
}

const SavedV2AppStateSchema = z.looseObject({
  version: z.literal(2),
})

const migrateV2ToV3: MigrationStep = {
  fromVersion: 2,
  toVersion: 3,
  migrate: (raw) => {
    const saved = parseWith(SavedV2AppStateSchema)(raw)
    return saved.kind === 'err'
      ? err({ reason: 'invalid_schema', issues: saved.error })
      : ok({
          ...saved.value,
          version: 3,
          lectures: [],
        })
  },
}

export const APP_STATE_MIGRATIONS: readonly MigrationStep[] = [migrateV1ToV2, migrateV2ToV3]

const runningPause = (totalPausedMs = 0): PauseState => ({
  status: 'running',
  totalPausedMs,
})

const persistedAttemptFromExercise = (
  exercise: ExerciseState
): { readonly attempt: Attempt | null; readonly pause: PauseState } => {
  switch (exercise.phase.status) {
    case 'idle':
      return { attempt: null, pause: runningPause() }
    case 'starting':
    case 'loading':
      return { attempt: exercise.phase.previous, pause: runningPause() }
    case 'active':
    case 'restarting':
    case 'submitting':
      return { attempt: exercise.phase.attempt, pause: exercise.phase.pause }
    default:
      return assertNever(exercise.phase)
  }
}

const persistedLearnerFromSession = (session: SessionState): PersistedAppState['learner'] => {
  switch (session.status) {
    case 'anonymous':
    case 'loading':
    case 'error':
      return null
    case 'signed_in':
      return session.learner
    default:
      return assertNever(session)
  }
}

const persistedQuizResult = (phase: LectureQuizPhase): LectureQuizResult | null => {
  switch (phase.status) {
    case 'idle':
      return null
    case 'submitting':
      return phase.lastResult
    case 'graded':
      return phase.result
    default:
      return assertNever(phase)
  }
}

export const emptyPostmortemDraft = (): PostmortemDraft => ({
  summary: '',
  impact: '',
  timeline: [{ minutesIn: 0, description: '' }],
  contributingFactors: [''],
  actionItems: [''],
  commitSha: '',
  handoffNote: '',
})

export const debriefForAttempt = (debrief: DebriefState, attempt: Attempt | null): DebriefState =>
  debrief.stage === 'outage' &&
  attempt !== null &&
  attempt.state.status === 'graded' &&
  attempt.state.outcome === 'passed' &&
  attempt.state.policy.pressure !== 'practice'
    ? {
        stage: 'debrief',
        attemptId: attempt.id,
        draft: emptyPostmortemDraft(),
        submit: { status: 'idle' },
        result: null,
        error: null,
      }
    : debrief

export const knownPrevention = (check: PreventionCheck): PreventionStatus | null => {
  switch (check.status) {
    case 'idle':
      return null
    case 'loading':
    case 'error':
      return check.previous
    case 'loaded':
      return check.prevention
    default:
      return assertNever(check)
  }
}

const persistedDebrief = (debrief: DebriefState): PersistedDebrief => {
  switch (debrief.stage) {
    case 'outage':
    case 'closed':
      return debrief
    case 'debrief':
      return {
        stage: 'debrief',
        attemptId: debrief.attemptId,
        draft: debrief.draft,
        result: debrief.result,
      }
    case 'rematch':
      return {
        stage: 'rematch',
        attemptId: debrief.attemptId,
        postmortem: debrief.postmortem,
        preventionFollows: debrief.preventionFollows,
        draft: debrief.draft,
      }
    case 'prevention':
      return {
        stage: 'prevention',
        attemptId: debrief.attemptId,
        postmortem: debrief.postmortem,
        rematch: debrief.rematch,
        prevention: knownPrevention(debrief.check),
      }
    default:
      return assertNever(debrief)
  }
}

const hydrateDebrief = (persisted: PersistedDebrief): DebriefState => {
  switch (persisted.stage) {
    case 'outage':
    case 'closed':
      return persisted
    case 'debrief':
      return { ...persisted, submit: { status: 'idle' }, error: null }
    case 'rematch':
      return { ...persisted, submit: { status: 'idle' }, error: null }
    case 'prevention':
      return {
        stage: 'prevention',
        attemptId: persisted.attemptId,
        postmortem: persisted.postmortem,
        rematch: persisted.rematch,
        check:
          persisted.prevention === null
            ? { status: 'idle' }
            : { status: 'loaded', prevention: persisted.prevention },
      }
    default:
      return assertNever(persisted)
  }
}

export const toPersistedState = (state: AppState): PersistedAppState => ({
  version: APP_STATE_VERSION,
  learner: persistedLearnerFromSession(state.session),
  grades: state.grades,
  exercises: state.exercises.map((exercise): PersistedExercise => {
    const { attempt, pause } = persistedAttemptFromExercise(exercise)
    return {
      exerciseId: exercise.exerciseId,
      attempt,
      history: exercise.history,
      draftNote: exercise.draftNote,
      clockPreference: exercise.clockPreference,
      pause,
      hintsRevealed: exercise.hintsRevealed,
      stakeholdersEnabled: exercise.stakeholdersEnabled,
      room: {
        scriptedMessages: exercise.room.scriptedMessages,
        firedBeatIds: exercise.room.firedBeatIds,
        symptomCleared: exercise.room.symptomCleared,
      },
      debrief: persistedDebrief(exercise.debrief),
    }
  }),
  lectures: state.lectures.map((lecture): PersistedLecture => ({
    lectureId: lecture.lectureId,
    positionSeconds: lecture.positionSeconds,
    lastQuizResult: persistedQuizResult(lecture.quiz.phase),
  })),
  pagingWindow: state.pagingWindow,
  gradeRecords: state.gradeRecords,
})

const normalizePauseForAttempt = (attempt: Attempt, pause: PauseState): PauseState => {
  const canStayPaused =
    attempt.state.status === 'running' && attempt.state.policy.pressure === 'practice'
  if (pause.status === 'paused' && !canStayPaused) {
    return runningPause(pause.totalPausedMs)
  }
  return pause
}

const normalizeHintsForAttempt = (attempt: Attempt | null, hintsRevealed: number): number =>
  attempt !== null && attempt.state.policy.pressure !== 'practice' ? 0 : Math.max(0, hintsRevealed)

const hydratePagingWindow = (persisted: PersistedAppState['pagingWindow']) => {
  if (persisted === undefined) return DEFAULT_PAGING_WINDOW
  const validated = validatePagingWindow(persisted)
  return validated.kind === 'ok' ? validated.value : DEFAULT_PAGING_WINDOW
}

export const hydrateAppState = (persisted: PersistedAppState): AppState => ({
  session: { status: 'anonymous' },
  grades: persisted.grades,
  gradeRecords: persisted.gradeRecords ?? [],
  exercises: persisted.exercises.map((entry): ExerciseState => ({
    exerciseId: entry.exerciseId,
    phase:
      entry.attempt === null
        ? { status: 'idle' }
        : {
            status: 'active',
            attempt: entry.attempt,
            pause: normalizePauseForAttempt(entry.attempt, entry.pause),
          },
    history: entry.history,
    draftNote: entry.draftNote,
    clockPreference: entry.clockPreference,
    hintsRevealed: normalizeHintsForAttempt(entry.attempt, entry.hintsRevealed ?? 0),
    stakeholdersEnabled: entry.stakeholdersEnabled ?? false,
    lastError: null,
    alerts: { sync: { status: 'idle' }, pendingActions: [], error: null },
    room: {
      post: { status: 'idle' },
      error: null,
      scriptedMessages: entry.room?.scriptedMessages ?? [],
      firedBeatIds: entry.room?.firedBeatIds ?? [],
      symptomCleared: entry.room?.symptomCleared ?? false,
    },
    debrief: debriefForAttempt(
      entry.debrief === undefined ? { stage: 'outage' } : hydrateDebrief(entry.debrief),
      entry.attempt
    ),
  })),
  videoManifest: { status: 'idle' },
  lectures: persisted.lectures.map((entry): LectureState => ({
    lectureId: entry.lectureId,
    positionSeconds: entry.positionSeconds,
    playback: { status: 'idle' },
    quiz: {
      answers:
        entry.lastQuizResult === null
          ? []
          : entry.lastQuizResult.results.map(({ questionId, selectedOptionId }) => ({
              questionId,
              selectedOptionId,
            })),
      phase:
        entry.lastQuizResult === null
          ? { status: 'idle' }
          : { status: 'graded', result: entry.lastQuizResult },
      error: null,
    },
  })),
  pagingWindow: hydratePagingWindow(persisted.pagingWindow),
  storage: { status: 'ok' },
})

const stepThroughMigrations = (
  raw: unknown,
  targetVersion: number,
  steps: readonly MigrationStep[],
  visited: readonly number[]
): Result<unknown, PersistenceError> => {
  const envelope = parseWith(VersionEnvelopeSchema)(raw)
  if (envelope.kind === 'err') {
    return err({ reason: 'invalid_schema', issues: envelope.error })
  }

  const { version } = envelope.value
  if (version === targetVersion) return ok(raw)
  if (version > targetVersion || visited.includes(version)) {
    return err({ reason: 'unsupported_version', version })
  }

  const step = steps.find((candidate) => candidate.fromVersion === version)
  if (step === undefined || step.toVersion <= step.fromVersion || step.toVersion > targetVersion) {
    return err({ reason: 'unsupported_version', version })
  }

  const migrated = step.migrate(raw)
  if (migrated.kind === 'err') return migrated

  const nextEnvelope = parseWith(VersionEnvelopeSchema)(migrated.value)
  if (nextEnvelope.kind === 'err' || nextEnvelope.value.version !== step.toVersion) {
    return err({
      reason: 'migration_failed',
      fromVersion: step.fromVersion,
      message: `Migration from v${step.fromVersion} did not produce v${step.toVersion}`,
    })
  }

  return stepThroughMigrations(migrated.value, targetVersion, steps, [...visited, version])
}

export const migrateToVersion = <S extends z.ZodType>(
  raw: unknown,
  targetVersion: number,
  schema: S,
  steps: readonly MigrationStep[]
): Result<z.output<S>, PersistenceError> => {
  const migrated = stepThroughMigrations(raw, targetVersion, steps, [])
  if (migrated.kind === 'err') return migrated

  const parsed = parseWith(schema)(migrated.value)
  return parsed.kind === 'ok'
    ? ok(parsed.value)
    : err({ reason: 'invalid_schema', issues: parsed.error })
}

export const migratePersistedValue = (
  raw: unknown,
  steps: readonly MigrationStep[] = APP_STATE_MIGRATIONS
): Result<PersistedAppState, PersistenceError> =>
  migrateToVersion(raw, APP_STATE_VERSION, PersistedAppStateSchema, steps)

export const parseAppState = (
  raw: string,
  steps: readonly MigrationStep[] = APP_STATE_MIGRATIONS
): Result<PersistedAppState, PersistenceError> => {
  const decoded = decodeJson(raw)
  if (decoded.kind === 'err') return decoded
  return migratePersistedValue(decoded.value, steps)
}

const decodeJson = (raw: string): Result<unknown, PersistenceError> => {
  try {
    const value: unknown = JSON.parse(raw)
    return ok(value)
  } catch {
    return err({ reason: 'invalid_json' })
  }
}

export const serializeAppState = (snapshot: PersistedAppState): string =>
  JSON.stringify(snapshot, null, 2)
