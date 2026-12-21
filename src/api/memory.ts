import { loadOutline } from '@sra/content/outline'
import { notStarted, replacement, transition, type InvalidTransition } from '@sra/domain/attempt'
import {
  AttemptSchema,
  MeResponseSchema,
  type ApiError,
  type Attempt,
  type AttemptId,
  type ExerciseId,
  type Grade,
  type Learner,
  type MeResponse,
  type Outcome,
  type RestartPolicy,
  type Seed,
  type StartAttemptRequest,
  type SubmitAttemptRequest,
} from '@sra/domain/contract'
import { standing } from '@sra/domain/course'
import { assertNever } from '@sra/domain/exhaustive'
import { parseAttemptId, parseLearnerId } from '@sra/domain/ids'
import { parseWith, type ParseIssue } from '@sra/domain/parse'
import { seedFromKey, variantFor, type NonEmpty } from '@sra/domain/random'
import { err, ok, type Result } from '@sra/domain/result'

import type { ApiClient } from './client'

export type MemoryExercise = {
  readonly id: ExerciseId
  readonly policy: RestartPolicy
  readonly variants: NonEmpty<string>
}

export type MemoryApiClientOptions = {
  readonly learner?: Learner
  readonly grades?: readonly Grade[]
  readonly exercises?: readonly MemoryExercise[]
  readonly now?: () => number
  readonly gradeAttempt?: (attempt: Attempt, request: SubmitAttemptRequest) => Outcome
}

type MemoryState = {
  readonly nextAttemptNumber: number
  readonly grades: readonly Grade[]
  readonly attempts: ReadonlyMap<AttemptId, Attempt>
  readonly activeByExercise: ReadonlyMap<ExerciseId, AttemptId>
  readonly lastVariantByExercise: ReadonlyMap<ExerciseId, string>
}

const DEFAULT_VARIANTS: NonEmpty<string> = ['variant-a', 'variant-b', 'variant-c']
const DEFAULT_ACT_FINAL_RESTART_LIMIT = 2
const DEFAULT_START_TIME = 1_700_000_000_000
const DEFAULT_TIME_STEP = 1_000
const DEFAULT_START_REQUEST: StartAttemptRequest = { mode: 'start' }
const DEFAULT_SUBMIT_REQUEST: SubmitAttemptRequest = { note: '' }

const requireValid = <T>(parsed: Result<T, readonly ParseIssue[]>, label: string): T => {
  if (parsed.kind === 'ok') return parsed.value
  throw new Error(`Invalid built-in ${label}: ${JSON.stringify(parsed.error)}`)
}

const defaultLearner = (): Learner => ({
  id: requireValid(parseLearnerId('learner-local'), 'learner id'),
  displayName: 'Local Learner',
  seed: seedFromKey('learner-local'),
})

const defaultExercises = (): readonly MemoryExercise[] => {
  const outline = loadOutline()
  if (outline.kind === 'err') {
    throw new Error(`Course outline failed to load: ${JSON.stringify(outline.error)}`)
  }
  return outline.value.acts.flatMap((act): readonly MemoryExercise[] => [
    ...act.modules.flatMap((module): readonly MemoryExercise[] => [
      ...module.lectures.map((lecture): MemoryExercise => ({
        id: lecture.exercise.id,
        policy: { pressure: 'practice' },
        variants: DEFAULT_VARIANTS,
      })),
      {
        id: module.outage.id,
        policy: { pressure: 'module_final' },
        variants: DEFAULT_VARIANTS,
      },
    ]),
    {
      id: act.final.id,
      policy: { pressure: 'act_final', restartLimit: DEFAULT_ACT_FINAL_RESTART_LIMIT },
      variants: DEFAULT_VARIANTS,
    },
  ])
}

const createDeterministicClock = (): (() => number) => {
  let current = DEFAULT_START_TIME
  return () => {
    const value = current
    current += DEFAULT_TIME_STEP
    return value
  }
}

const pickVariant = (
  seed: Seed,
  exercise: MemoryExercise,
  excludeVariant: string | undefined,
  salt: string
): string => {
  const effectiveSeed = salt.length === 0 ? seed : seedFromKey(salt, seed)
  if (excludeVariant !== undefined) {
    const [first, ...rest] = exercise.variants.filter((variant) => variant !== excludeVariant)
    if (first !== undefined) {
      return variantFor(effectiveSeed, { exerciseId: exercise.id, variants: [first, ...rest] })
    }
  }
  return variantFor(effectiveSeed, { exerciseId: exercise.id, variants: exercise.variants })
}

const invalidTransitionToApiError = (failure: InvalidTransition): ApiError => {
  switch (failure.reason) {
    case 'restart_limit_reached':
      return {
        code: 'restart_limit_reached',
        message: `Restart limit of ${failure.restartLimit} reached`,
        restartLimit: failure.restartLimit,
      }
    case 'restart_needs_new_variant':
      return {
        code: 'conflict',
        message: `Restart requires a different variant than ${failure.variant}`,
      }
    case 'event_not_allowed':
      return {
        code: 'conflict',
        message: `Cannot apply ${failure.event} while attempt is ${failure.status}`,
      }
    default:
      return assertNever(failure)
  }
}

const validateContract = <T>(parsed: Result<T, readonly ParseIssue[]>): Result<T, ApiError> =>
  parsed.kind === 'ok'
    ? parsed
    : err({
        code: 'invalid_response',
        status: 500,
        message: 'In-memory client produced a response that did not match the wire contract',
      })

const nextAttemptId = (attemptNumber: number): AttemptId =>
  requireValid(parseAttemptId(`attempt-${attemptNumber}`), 'attempt id')

const withMapEntry = <K, V>(map: ReadonlyMap<K, V>, key: K, value: V): ReadonlyMap<K, V> => {
  const next = new Map(map)
  next.set(key, value)
  return next
}

const withoutMapEntry = <K, V>(map: ReadonlyMap<K, V>, key: K): ReadonlyMap<K, V> => {
  const next = new Map(map)
  next.delete(key)
  return next
}

export const createMemoryApiClient = (options: MemoryApiClientOptions = {}): ApiClient => {
  const learner = options.learner ?? defaultLearner()
  const clock = options.now ?? createDeterministicClock()
  const gradeAttempt = options.gradeAttempt ?? ((): Outcome => 'passed')
  const exercises = new Map(
    (options.exercises ?? defaultExercises()).map((exercise) => [exercise.id, exercise] as const)
  )

  let state: MemoryState = {
    nextAttemptNumber: 1,
    grades: [...(options.grades ?? [])],
    attempts: new Map(),
    activeByExercise: new Map(),
    lastVariantByExercise: new Map(),
  }

  const getMe = async (): Promise<Result<MeResponse, ApiError>> =>
    validateContract(parseWith(MeResponseSchema)({ learner, grades: state.grades }))

  const startFresh = (exercise: MemoryExercise): Result<Attempt, ApiError> => {
    const activeId = state.activeByExercise.get(exercise.id)
    if (activeId !== undefined) {
      return err({
        code: 'conflict',
        message: `Attempt ${activeId} is already running for exercise ${exercise.id}`,
      })
    }

    const needsNewVariant =
      exercise.policy.pressure === 'module_final' &&
      standing(state.grades, exercise.id).status === 'failed'
    const previousVariant = needsNewVariant
      ? state.lastVariantByExercise.get(exercise.id)
      : undefined
    const salt = state.lastVariantByExercise.has(exercise.id)
      ? `attempt:${state.nextAttemptNumber}`
      : ''
    const variant = pickVariant(learner.seed, exercise, previousVariant, salt)

    const started = transition(notStarted(exercise.id, exercise.policy, variant), {
      type: 'started',
      at: clock(),
    })
    if (started.kind === 'err') return err(invalidTransitionToApiError(started.error))

    const id = nextAttemptId(state.nextAttemptNumber)
    const validated = validateContract(parseWith(AttemptSchema)({ id, state: started.value }))
    if (validated.kind === 'err') return validated

    state = {
      ...state,
      nextAttemptNumber: state.nextAttemptNumber + 1,
      attempts: withMapEntry(state.attempts, id, validated.value),
      activeByExercise: withMapEntry(state.activeByExercise, exercise.id, id),
      lastVariantByExercise: withMapEntry(state.lastVariantByExercise, exercise.id, variant),
    }
    return validated
  }

  const restartActive = (exercise: MemoryExercise): Result<Attempt, ApiError> => {
    const activeId = state.activeByExercise.get(exercise.id)
    const activeAttempt = activeId === undefined ? undefined : state.attempts.get(activeId)
    if (activeAttempt === undefined) {
      return err({
        code: 'conflict',
        message: `No running attempt to restart for exercise ${exercise.id}`,
      })
    }

    const excludeVariant =
      exercise.policy.pressure === 'practice' ? undefined : activeAttempt.state.variant
    const nextVariant = pickVariant(
      learner.seed,
      exercise,
      excludeVariant,
      `restart:${state.nextAttemptNumber}`
    )
    const at = clock()
    const abandonedResult = transition(activeAttempt.state, {
      type: 'restarted',
      at,
      variant: nextVariant,
    })
    if (abandonedResult.kind === 'err') {
      return err(invalidTransitionToApiError(abandonedResult.error))
    }
    if (abandonedResult.value.status !== 'abandoned') {
      return err({ code: 'server_error', message: 'Expected abandoned state after restart' })
    }

    const restarted = transition(replacement(abandonedResult.value), { type: 'started', at })
    if (restarted.kind === 'err') return err(invalidTransitionToApiError(restarted.error))

    const abandonedValidated = validateContract(
      parseWith(AttemptSchema)({ id: activeAttempt.id, state: abandonedResult.value })
    )
    if (abandonedValidated.kind === 'err') return abandonedValidated

    const newId = nextAttemptId(state.nextAttemptNumber)
    const newValidated = validateContract(
      parseWith(AttemptSchema)({ id: newId, state: restarted.value })
    )
    if (newValidated.kind === 'err') return newValidated

    const attemptsWithAbandoned = withMapEntry(
      state.attempts,
      activeAttempt.id,
      abandonedValidated.value
    )
    state = {
      ...state,
      nextAttemptNumber: state.nextAttemptNumber + 1,
      attempts: withMapEntry(attemptsWithAbandoned, newId, newValidated.value),
      activeByExercise: withMapEntry(state.activeByExercise, exercise.id, newId),
      lastVariantByExercise: withMapEntry(state.lastVariantByExercise, exercise.id, nextVariant),
    }
    return newValidated
  }

  const startAttempt = async (
    exerciseId: ExerciseId,
    request: StartAttemptRequest = DEFAULT_START_REQUEST
  ): Promise<Result<Attempt, ApiError>> => {
    const exercise = exercises.get(exerciseId)
    if (exercise === undefined) {
      return err({ code: 'not_found', message: `Exercise ${exerciseId} not found` })
    }
    switch (request.mode) {
      case 'start':
        return startFresh(exercise)
      case 'restart':
        return restartActive(exercise)
      default:
        return assertNever(request.mode)
    }
  }

  const getAttempt = async (attemptId: AttemptId): Promise<Result<Attempt, ApiError>> => {
    const attempt = state.attempts.get(attemptId)
    if (attempt === undefined) {
      return err({ code: 'not_found', message: `Attempt ${attemptId} not found` })
    }
    return validateContract(parseWith(AttemptSchema)(attempt))
  }

  const submitAttempt = async (
    attemptId: AttemptId,
    request: SubmitAttemptRequest = DEFAULT_SUBMIT_REQUEST
  ): Promise<Result<Attempt, ApiError>> => {
    const attempt = state.attempts.get(attemptId)
    if (attempt === undefined) {
      return err({ code: 'not_found', message: `Attempt ${attemptId} not found` })
    }

    const at = clock()
    const afterMessage =
      request.note.trim().length > 0
        ? transition(attempt.state, { type: 'message_posted', at, body: request.note })
        : ok(attempt.state)
    if (afterMessage.kind === 'err') return err(invalidTransitionToApiError(afterMessage.error))

    const submitted = transition(afterMessage.value, { type: 'submitted', at })
    if (submitted.kind === 'err') return err(invalidTransitionToApiError(submitted.error))

    const outcome = gradeAttempt({ id: attemptId, state: submitted.value }, request)
    const graded = transition(submitted.value, { type: 'graded', at: clock(), outcome })
    if (graded.kind === 'err') return err(invalidTransitionToApiError(graded.error))

    const validated = validateContract(
      parseWith(AttemptSchema)({ id: attemptId, state: graded.value })
    )
    if (validated.kind === 'err') return validated

    state = {
      ...state,
      grades: [...state.grades, { exerciseId: attempt.state.exerciseId, outcome }],
      attempts: withMapEntry(state.attempts, attemptId, validated.value),
      activeByExercise: withoutMapEntry(state.activeByExercise, attempt.state.exerciseId),
    }
    return validated
  }

  return { getMe, startAttempt, getAttempt, submitAttempt }
}
