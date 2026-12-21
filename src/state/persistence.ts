import {
  AttemptSchema,
  ExerciseIdSchema,
  GradeSchema,
  LearnerSchema,
  type Attempt,
} from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'
import { parseWith } from '@sra/domain/parse'
import { err, ok, type Result } from '@sra/domain/result'
import { z } from 'zod'

import type {
  AppState,
  ExerciseState,
  PauseState,
  PersistedAppState,
  PersistedExercise,
  PersistenceError,
  SessionState,
} from './types'

export const APP_STATE_KEY = 'sra:app:v1'
export const APP_STATE_VERSION = 1 as const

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

export const PersistedExerciseSchema = z
  .object({
    exerciseId: ExerciseIdSchema,
    attempt: AttemptSchema.nullable(),
    history: z.array(AttemptSchema).readonly(),
    draftNote: z.string(),
    clockPreference: ClockPreferenceSchema,
    pause: PauseStateSchema,
  })
  .readonly()

export const PersistedAppStateSchema = z
  .object({
    version: z.literal(APP_STATE_VERSION),
    learner: LearnerSchema.nullable(),
    grades: z.array(GradeSchema).readonly(),
    exercises: z.array(PersistedExerciseSchema).readonly(),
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

export const APP_STATE_MIGRATIONS: readonly MigrationStep[] = []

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
    case 'idle':
    case 'loading':
    case 'error':
      return null
    case 'ready':
    case 'refreshing':
      return session.learner
    default:
      return assertNever(session)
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
    }
  }),
})

const normalizePauseForAttempt = (attempt: Attempt, pause: PauseState): PauseState => {
  const canStayPaused =
    attempt.state.status === 'running' && attempt.state.policy.pressure === 'practice'
  if (pause.status === 'paused' && !canStayPaused) {
    return runningPause(pause.totalPausedMs)
  }
  return pause
}

export const hydrateAppState = (persisted: PersistedAppState): AppState => ({
  session:
    persisted.learner === null
      ? { status: 'idle' }
      : { status: 'ready', learner: persisted.learner },
  grades: persisted.grades,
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
    lastError: null,
  })),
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
