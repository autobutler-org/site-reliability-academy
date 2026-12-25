import { notStarted, transition } from '@sra/domain/attempt'
import type { Attempt, AttemptId, ExerciseId, Learner } from '@sra/domain/contract'
import { parseAttemptId, parseExerciseId, parseLearnerId, parseLectureId } from '@sra/domain/ids'
import { seedFromKey } from '@sra/domain/random'
import { err, ok } from '@sra/domain/result'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import {
  lessonStatus,
  parseProgress,
  PROGRESS_KEY,
  serializeProgress,
  type Progress,
} from '../progress/progress'
import { createProgressStore } from '../progress/store'
import { STORAGE_KEY as GAME_STORAGE_KEY } from '../store/persistence'
import {
  APP_STATE_KEY,
  APP_STATE_MIGRATIONS,
  APP_STATE_VERSION,
  hydrateAppState,
  migratePersistedValue,
  migrateToVersion,
  parseAppState,
  serializeAppState,
  toPersistedState,
  type MigrationStep,
} from './persistence'
import { initialAppState, update } from './reducer'
import {
  getExerciseState,
  getLectureState,
  selectActiveAttempt,
  selectSavedGradeRecords,
} from './selectors'
import { clearAppState, loadAppState, saveAppState, type StorageLike } from './storage'

const must = <T>(
  result: { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'err' }
): T => {
  if (result.kind === 'ok') return result.value
  throw new Error('Expected ok fixture')
}

const PRACTICE_ID: ExerciseId = must(parseExerciseId('ex-practice-1'))
const OUTAGE_ID: ExerciseId = must(parseExerciseId('ex-outage-1'))
const ATTEMPT_1_ID: AttemptId = must(parseAttemptId('attempt-1'))
const ATTEMPT_2_ID: AttemptId = must(parseAttemptId('attempt-2'))

const LEARNER: Learner = {
  id: must(parseLearnerId('learner-1')),
  displayName: 'Margaret Hamilton',
  seed: seedFromKey('learner-1'),
}

const runningAttempt = (
  id: AttemptId,
  exerciseId: ExerciseId,
  pressure: 'practice' | 'module_final'
): Attempt => ({
  id,
  state: must(
    transition(notStarted(exerciseId, { pressure }, 'variant-a'), { type: 'started', at: 1_000 })
  ),
})

const createFakeStorage = (
  initial: Readonly<Record<string, string>> = {}
): StorageLike & { readonly data: Record<string, string> } => {
  const data: Record<string, string> = { ...initial }
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value
    },
    removeItem: (key) => {
      delete data[key]
    },
  }
}

describe('application state persistence and migration', () => {
  it('round-trips persisted state and strips transient in-flight phases', () => {
    const attempt1 = runningAttempt(ATTEMPT_1_ID, PRACTICE_ID, 'practice')
    const attempt2 = runningAttempt(ATTEMPT_2_ID, OUTAGE_ID, 'module_final')

    let state = initialAppState()
    state = update(state, {
      type: 'session_loaded',
      learner: LEARNER,
      github: { id: 7, login: 'ada', avatarUrl: 'https://avatars.example.test/ada.png' },
      grades: [{ exerciseId: PRACTICE_ID, outcome: 'passed' }],
    }).state
    state = update(state, {
      type: 'draft_note_changed',
      exerciseId: PRACTICE_ID,
      note: 'Saved work',
    }).state
    state = update(state, {
      type: 'attempt_loaded',
      exerciseId: PRACTICE_ID,
      attempt: attempt1,
    }).state
    state = update(state, {
      type: 'attempt_paused',
      exerciseId: PRACTICE_ID,
      at: 2_500,
    }).state
    state = update(state, {
      type: 'attempt_loaded',
      exerciseId: OUTAGE_ID,
      attempt: attempt2,
    }).state
    state = update(state, {
      type: 'attempt_submit_requested',
      exerciseId: OUTAGE_ID,
    }).state

    const snapshot = toPersistedState(state)
    const raw = serializeAppState(snapshot)
    const parsed = parseAppState(raw)

    expect(parsed.kind).toBe('ok')
    if (parsed.kind !== 'ok') return

    expect(parsed.value.learner).toEqual(LEARNER)
    const hydrated = hydrateAppState(parsed.value)
    expect(hydrated.session).toEqual({ status: 'anonymous' })
    expect(hydrated.grades).toEqual([{ exerciseId: PRACTICE_ID, outcome: 'passed' }])
    expect(getExerciseState(hydrated, PRACTICE_ID)).toMatchObject({
      draftNote: 'Saved work',
      phase: {
        status: 'active',
        attempt: attempt1,
        pause: { status: 'paused', pausedAt: 2_500, totalPausedMs: 0 },
      },
    })
    expect(getExerciseState(hydrated, OUTAGE_ID).phase).toEqual({
      status: 'active',
      attempt: attempt2,
      pause: { status: 'running', totalPausedMs: 0 },
    })
  })

  it('normalizes persisted pause state when hydrating a non-practice attempt', () => {
    const outage = runningAttempt(ATTEMPT_2_ID, OUTAGE_ID, 'module_final')
    const hydrated = hydrateAppState({
      version: APP_STATE_VERSION,
      learner: null,
      grades: [],
      exercises: [
        {
          exerciseId: OUTAGE_ID,
          attempt: outage,
          history: [],
          draftNote: '',
          clockPreference: 'timed',
          pause: { status: 'paused', pausedAt: 2_000, totalPausedMs: 500 },
        },
      ],
      lectures: [],
    })

    expect(getExerciseState(hydrated, OUTAGE_ID).phase).toEqual({
      status: 'active',
      attempt: outage,
      pause: { status: 'running', totalPausedMs: 500 },
    })
  })

  it('migrates an older saved state version with a pure migration function', () => {
    const v0Schema = z
      .object({
        version: z.literal(0),
        learner: z.object({
          id: z.string(),
          displayName: z.string(),
          seed: z.number(),
        }),
        passedExercises: z.array(z.string()),
      })
      .readonly()

    const migrateV0ToV1: MigrationStep = {
      fromVersion: 0,
      toVersion: 1,
      migrate: (raw) => {
        const parsed = v0Schema.safeParse(raw)
        if (!parsed.success) {
          return err({
            reason: 'migration_failed',
            fromVersion: 0,
            message: 'Invalid v0 payload',
          })
        }
        return ok({
          version: 1,
          learner: parsed.data.learner,
          grades: parsed.data.passedExercises.map((exerciseId) => ({
            exerciseId,
            outcome: 'passed',
          })),
          exercises: [],
        })
      },
    }

    const storage = createFakeStorage({
      [APP_STATE_KEY]: JSON.stringify({
        version: 0,
        learner: LEARNER,
        passedExercises: [PRACTICE_ID],
      }),
    })

    const loaded = loadAppState(storage, { migrations: [migrateV0ToV1, ...APP_STATE_MIGRATIONS] })
    expect(loaded.status).toBe('loaded')
    expect(loaded.state.session).toEqual({ status: 'anonymous' })
    expect(loaded.state.grades).toEqual([{ exerciseId: PRACTICE_ID, outcome: 'passed' }])
  })

  it('loads a save written before alerts and room messages grew their wire shapes', () => {
    const begun = {
      exerciseId: PRACTICE_ID,
      policy: { pressure: 'practice' },
      variant: 'variant-a',
      restarts: 0,
      startedAt: 1_000,
      alerts: [{ at: 1_100, name: 'HighErrorRate' }],
      messages: [
        { at: 1_200, body: 'looking at the ingress' },
        { at: 1_300, body: 'rolled back' },
      ],
    }
    const savedV1 = {
      version: 1,
      learner: LEARNER,
      grades: [{ exerciseId: PRACTICE_ID, outcome: 'passed' }],
      exercises: [
        {
          exerciseId: PRACTICE_ID,
          attempt: { id: ATTEMPT_2_ID, state: { ...begun, status: 'running' } },
          history: [
            {
              id: ATTEMPT_1_ID,
              state: {
                ...begun,
                status: 'graded',
                submittedAt: 2_000,
                gradedAt: 3_000,
                outcome: 'passed',
              },
            },
          ],
          draftNote: 'half a note',
          clockPreference: 'untimed',
          pause: { status: 'paused', pausedAt: 1_500, totalPausedMs: 0 },
        },
        {
          exerciseId: OUTAGE_ID,
          attempt: null,
          history: [],
          draftNote: '',
          clockPreference: 'timed',
          pause: { status: 'running', totalPausedMs: 0 },
        },
      ],
    }
    const storage = createFakeStorage({ [APP_STATE_KEY]: JSON.stringify(savedV1) })

    const loaded = loadAppState(storage)
    expect(loaded.status).toBe('loaded')
    expect(loaded.state.grades).toEqual(savedV1.grades)

    const upgraded = {
      alerts: [
        {
          id: 'saved-alert-1',
          name: 'HighErrorRate',
          labels: { alertname: 'HighErrorRate' },
          annotations: { summary: 'HighErrorRate', description: '' },
          severity: 'warning',
          status: 'firing',
          source: 'scripted',
          firedAt: 1_100,
        },
      ],
      messages: [
        {
          id: 'saved-message-1',
          at: 1_200,
          sender: { kind: 'learner' },
          body: 'looking at the ingress',
        },
        { id: 'saved-message-2', at: 1_300, sender: { kind: 'learner' }, body: 'rolled back' },
      ],
    }
    const exercise = getExerciseState(loaded.state, PRACTICE_ID)
    expect(exercise.draftNote).toBe('half a note')
    expect(exercise.clockPreference).toBe('untimed')
    expect(exercise.phase).toEqual({
      status: 'active',
      attempt: { id: ATTEMPT_2_ID, state: { ...begun, ...upgraded, status: 'running' } },
      pause: { status: 'paused', pausedAt: 1_500, totalPausedMs: 0 },
    })
    expect(exercise.history).toEqual([
      { id: ATTEMPT_1_ID, state: { ...savedV1.exercises[0]?.history[0]?.state, ...upgraded } },
    ])
    expect(getExerciseState(loaded.state, OUTAGE_ID).phase).toEqual({ status: 'idle' })

    expect(toPersistedState(loaded.state).version).toBe(APP_STATE_VERSION)
    expect(parseAppState(serializeAppState(toPersistedState(loaded.state)))).toEqual(
      ok(toPersistedState(loaded.state))
    )

    const savedV2 = {
      version: 2,
      learner: LEARNER,
      grades: savedV1.grades,
      exercises: [],
    }
    const v2Storage = createFakeStorage({ [APP_STATE_KEY]: JSON.stringify(savedV2) })
    const loadedV2 = loadAppState(v2Storage)
    expect(loadedV2.status).toBe('loaded')
    expect(loadedV2.state.lectures).toEqual([])
    expect(toPersistedState(loadedV2.state).version).toBe(3)

    const lectureId = must(parseLectureId('lecture-1-1-1'))
    let withLecture = update(loadedV2.state, {
      type: 'lecture_video_position_changed',
      lectureId,
      positionSeconds: 142.8,
    }).state
    withLecture = update(withLecture, {
      type: 'lecture_quiz_submitted',
      lectureId,
      result: {
        lectureId,
        gradedAt: 5_000,
        outcome: 'passed',
        correctCount: 1,
        totalCount: 1,
        results: [
          {
            questionId: 'q-1',
            selectedOptionId: 'opt-a',
            correct: true,
            explanation: 'Correct.',
          },
        ],
      },
    }).state

    const roundTripped = parseAppState(serializeAppState(toPersistedState(withLecture)))
    expect(roundTripped.kind).toBe('ok')
    if (roundTripped.kind === 'ok') {
      const hydratedLecture = getLectureState(hydrateAppState(roundTripped.value), lectureId)
      expect(hydratedLecture.positionSeconds).toBe(142)
      expect(hydratedLecture.playback).toEqual({ status: 'idle' })
      expect(hydratedLecture.quiz.phase).toMatchObject({
        status: 'graded',
        result: { outcome: 'passed', correctCount: 1 },
      })
      expect(hydratedLecture.quiz.answers).toEqual([
        { questionId: 'q-1', selectedOptionId: 'opt-a' },
      ])
    }

    const notStartedSave = {
      ...savedV1,
      exercises: [
        {
          ...savedV1.exercises[1],
          attempt: {
            id: ATTEMPT_1_ID,
            state: {
              exerciseId: OUTAGE_ID,
              policy: { pressure: 'module_final' },
              variant: 'variant-a',
              restarts: 0,
              status: 'not_started',
            },
          },
        },
      ],
    }
    expect(migratePersistedValue(notStartedSave).kind).toBe('ok')

    const brokenV1 = { ...savedV1, exercises: [{ ...savedV1.exercises[0], history: 'none' }] }
    const broken = migratePersistedValue(brokenV1)
    expect(broken.kind).toBe('err')
    if (broken.kind === 'err') expect(broken.error.reason).toBe('invalid_schema')
  })

  it('chains multi-step migrations and rejects invalid, failing, cyclic, or unsupported versions', () => {
    const v2Schema = z
      .object({
        version: z.literal(2),
        tag: z.string(),
      })
      .readonly()

    const steps: readonly MigrationStep[] = [
      {
        fromVersion: 0,
        toVersion: 1,
        migrate: (raw) => {
          const parsed = z.object({ version: z.literal(0), label: z.string() }).safeParse(raw)
          return parsed.success
            ? ok({ version: 1, name: parsed.data.label })
            : err({ reason: 'migration_failed', fromVersion: 0, message: 'bad v0' })
        },
      },
      {
        fromVersion: 1,
        toVersion: 2,
        migrate: (raw) => {
          const parsed = z.object({ version: z.literal(1), name: z.string() }).safeParse(raw)
          return parsed.success
            ? ok({ version: 2, tag: parsed.data.name.toUpperCase() })
            : err({ reason: 'migration_failed', fromVersion: 1, message: 'bad v1' })
        },
      },
    ]

    const chained = migrateToVersion({ version: 0, label: 'alpha' }, 2, v2Schema, steps)
    expect(chained).toEqual(ok({ version: 2, tag: 'ALPHA' }))

    const failedStep = migrateToVersion({ version: 0, label: 123 }, 2, v2Schema, steps)
    expect(failedStep).toEqual(
      err({ reason: 'migration_failed', fromVersion: 0, message: 'bad v0' })
    )

    const wrongVersionStep: MigrationStep = {
      fromVersion: 0,
      toVersion: 1,
      migrate: () => ok({ version: 0 }),
    }
    const mismatched = migratePersistedValue({ version: 0 }, [wrongVersionStep])
    expect(mismatched.kind).toBe('err')
    if (mismatched.kind === 'err') {
      expect(mismatched.error.reason).toBe('migration_failed')
    }

    const nonAdvancing: MigrationStep = {
      fromVersion: 0,
      toVersion: 0,
      migrate: () => ok({ version: 0 }),
    }
    expect(migratePersistedValue({ version: 0 }, [nonAdvancing])).toEqual(
      err({ reason: 'unsupported_version', version: 0 })
    )

    expect(migratePersistedValue({ version: 99 })).toEqual(
      err({ reason: 'unsupported_version', version: 99 })
    )
    expect(migratePersistedValue({ version: 0 })).toEqual(
      err({ reason: 'unsupported_version', version: 0 })
    )

    const badOutputStep: MigrationStep = {
      fromVersion: 0,
      toVersion: 1,
      migrate: () => ok({ version: 1, learner: 'not-a-learner', grades: [], exercises: [] }),
    }
    const invalidFinal = migratePersistedValue({ version: 0 }, [
      badOutputStep,
      ...APP_STATE_MIGRATIONS,
    ])
    expect(invalidFinal.kind).toBe('err')
    if (invalidFinal.kind === 'err') {
      expect(invalidFinal.error.reason).toBe('invalid_schema')
    }
  })

  it('falls back safely on corrupt or invalid saves and handles throwing storage', () => {
    const corruptStorage = createFakeStorage({ [APP_STATE_KEY]: '{not valid json' })
    const corruptResult = loadAppState(corruptStorage)
    expect(corruptResult.status).toBe('discarded')
    expect(corruptResult.state.storage).toEqual({
      status: 'discarded_on_load',
      reason: 'invalid_json',
    })
    expect(corruptStorage.data[`${APP_STATE_KEY}:discarded`]).toBe('{not valid json')

    const badSchemaStorage = createFakeStorage({
      [APP_STATE_KEY]: JSON.stringify({
        version: 1,
        learner: null,
        grades: [{ exerciseId: '', outcome: 'passed' }],
        exercises: [],
      }),
    })
    const badSchemaResult = loadAppState(badSchemaStorage)
    expect(badSchemaResult.status).toBe('discarded')
    expect(badSchemaResult.state.storage).toEqual({
      status: 'discarded_on_load',
      reason: 'invalid_schema',
    })

    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota exceeded')
      },
      removeItem: () => {
        throw new Error('denied')
      },
    }
    expect(loadAppState(throwingStorage)).toEqual({
      status: 'empty',
      state: initialAppState(),
    })
    expect(saveAppState(throwingStorage, toPersistedState(initialAppState()))).toEqual(
      err('quota exceeded')
    )
    expect(() => clearAppState(throwingStorage)).not.toThrow()
    expect(loadAppState(undefined)).toEqual({ status: 'empty', state: initialAppState() })
    expect(saveAppState(undefined, toPersistedState(initialAppState()))).toEqual(ok(undefined))
  })

  it('preserves a real saved sra:progress:v1 value (checked items, timestamps, keep artifacts) and feauxbernetes:v1 intact', () => {
    const realSavedProgress: Progress = {
      version: 1,
      lessons: {
        'inkwell-boxes': {
          checked: ['explain-self-heal', 'spot-restart-loop'],
          startedAt: '2026-11-20T10:00:00.000Z',
          completedAt: '2026-11-20T10:45:00.000Z',
        },
        'inkwell-nines': {
          checked: ['tenfold'],
          startedAt: '2026-11-21T09:00:00.000Z',
          completedAt: '2026-11-21T09:30:00.000Z',
          keep: {
            kind: 'slo',
            sli: 'Checkouts that succeed within 2 seconds',
            target: 0.999,
            windowDays: 30,
            chosenAt: '2026-11-21T09:25:00.000Z',
          },
        },
        'inkwell-change': {
          checked: ['rollout-step'],
          startedAt: '2026-11-21T11:00:00.000Z',
        },
      },
      lastTrack: 'practitioner',
      lastLesson: 'inkwell-change',
    }
    const rawProgress = serializeProgress(realSavedProgress)
    const rawGameSave = JSON.stringify({ version: 1, game: { chapter: 2 }, scheduled: [] })

    const storage = createFakeStorage({
      [PROGRESS_KEY]: rawProgress,
      [GAME_STORAGE_KEY]: rawGameSave,
    })

    const initialLoad = loadAppState(storage)
    expect(initialLoad.status).toBe('empty')

    const attempt = runningAttempt(ATTEMPT_1_ID, PRACTICE_ID, 'practice')
    const updated = update(initialLoad.state, {
      type: 'attempt_loaded',
      exerciseId: PRACTICE_ID,
      attempt,
    }).state
    expect(saveAppState(storage, toPersistedState(updated))).toEqual(ok(undefined))

    const reloadedApp = loadAppState(storage)
    expect(reloadedApp.status).toBe('loaded')
    expect(selectActiveAttempt(reloadedApp.state, PRACTICE_ID)).toEqual(attempt)

    storage.setItem(APP_STATE_KEY, '{corrupt-app-save')
    expect(loadAppState(storage).status).toBe('discarded')

    clearAppState(storage)

    expect(storage.data[PROGRESS_KEY]).toBe(rawProgress)
    expect(storage.data[GAME_STORAGE_KEY]).toBe(rawGameSave)
    expect(parseProgress(storage.data[PROGRESS_KEY])).toEqual(realSavedProgress)

    const progressStore = createProgressStore(storage)
    expect(progressStore.discardedOnLoad).toBe(false)
    expect(progressStore.get()).toEqual(realSavedProgress)
    expect(lessonStatus(progressStore.get(), 'inkwell-boxes')).toBe('complete')
    expect(lessonStatus(progressStore.get(), 'inkwell-nines')).toBe('complete')
    expect(lessonStatus(progressStore.get(), 'inkwell-change')).toBe('in-progress')
    expect(progressStore.get().lessons['inkwell-nines']?.keep).toEqual(
      realSavedProgress.lessons['inkwell-nines']?.keep
    )
  })

  it('persists and hydrates humane pressure preferences while keeping earlier v3 saves compatible', () => {
    const practiceAttempt = runningAttempt(ATTEMPT_1_ID, PRACTICE_ID, 'practice')
    const outageAttempt = runningAttempt(ATTEMPT_2_ID, OUTAGE_ID, 'module_final')

    let state = initialAppState()
    state = update(state, {
      type: 'paging_window_changed',
      pagingWindow: { enabled: true, timeZone: 'Europe/London', startHour: 8, endHour: 19 },
    }).state
    state = update(state, {
      type: 'attempt_loaded',
      exerciseId: PRACTICE_ID,
      attempt: practiceAttempt,
    }).state
    state = update(state, {
      type: 'hint_revealed',
      exerciseId: PRACTICE_ID,
      totalHints: 3,
    }).state
    state = update(state, {
      type: 'stakeholders_toggled',
      exerciseId: PRACTICE_ID,
      enabled: true,
      at: 2_000,
    }).state

    const parsed = parseAppState(serializeAppState(toPersistedState(state)))
    expect(parsed.kind).toBe('ok')
    if (parsed.kind !== 'ok') return

    const hydrated = hydrateAppState(parsed.value)
    expect(hydrated.pagingWindow).toEqual({
      enabled: true,
      timeZone: 'Europe/London',
      startHour: 8,
      endHour: 19,
    })
    expect(getExerciseState(hydrated, PRACTICE_ID)).toMatchObject({
      hintsRevealed: 1,
      stakeholdersEnabled: true,
    })

    // Earlier v3 save without pagingWindow/hintsRevealed/stakeholdersEnabled loads cleanly
    const legacyV3 = {
      version: 3,
      learner: null,
      grades: [],
      exercises: [
        {
          exerciseId: OUTAGE_ID,
          attempt: outageAttempt,
          history: [],
          draftNote: 'earlier note',
          clockPreference: 'timed',
          pause: { status: 'running', totalPausedMs: 0 },
          hintsRevealed: 2,
        },
      ],
      lectures: [],
    }
    const parsedLegacy = parseAppState(JSON.stringify(legacyV3))
    expect(parsedLegacy.kind).toBe('ok')
    if (parsedLegacy.kind !== 'ok') return
    const hydratedLegacy = hydrateAppState(parsedLegacy.value)
    expect(hydratedLegacy.pagingWindow).toEqual({
      enabled: false,
      timeZone: 'UTC',
      startHour: 9,
      endHour: 18,
    })
    expect(getExerciseState(hydratedLegacy, OUTAGE_ID).hintsRevealed).toBe(0)
    expect(getExerciseState(hydratedLegacy, OUTAGE_ID).stakeholdersEnabled).toBe(false)

    // Invalid time zone in persisted pagingWindow falls back safely on hydrate
    const badZoneHydrated = hydrateAppState({
      version: APP_STATE_VERSION,
      learner: null,
      grades: [],
      exercises: [],
      lectures: [],
      pagingWindow: { enabled: true, timeZone: 'Invalid/Zone', startHour: 9, endHour: 18 },
    })
    expect(badZoneHydrated.pagingWindow).toEqual({
      enabled: false,
      timeZone: 'UTC',
      startHour: 9,
      endHour: 18,
    })
  })

  it('loads a value saved before grade records were kept exactly as it was, and adds the records after', () => {
    const lectureId = must(parseLectureId('lecture-1-1-1'))
    const quizResult = {
      lectureId,
      gradedAt: 5_000,
      outcome: 'passed',
      correctCount: 1,
      totalCount: 1,
      results: [
        { questionId: 'q-1', selectedOptionId: 'opt-a', correct: true, explanation: 'Correct.' },
      ],
    } as const
    const savedBefore = {
      version: 3,
      learner: null,
      grades: [{ exerciseId: PRACTICE_ID, outcome: 'passed' }],
      exercises: [
        {
          exerciseId: OUTAGE_ID,
          attempt: runningAttempt(ATTEMPT_2_ID, OUTAGE_ID, 'module_final'),
          history: [],
          draftNote: 'earlier note',
          clockPreference: 'untimed',
          pause: { status: 'running', totalPausedMs: 0 },
          hintsRevealed: 0,
          stakeholdersEnabled: false,
          room: { scriptedMessages: [], firedBeatIds: ['beat-1'], symptomCleared: true },
          debrief: { stage: 'outage' },
        },
      ],
      lectures: [{ lectureId, positionSeconds: 12, lastQuizResult: quizResult }],
      pagingWindow: { enabled: true, timeZone: 'Europe/London', startHour: 8, endHour: 19 },
    }
    const storage = createFakeStorage({ [APP_STATE_KEY]: JSON.stringify(savedBefore) })

    expect(parseAppState(JSON.stringify(savedBefore))).toEqual({ kind: 'ok', value: savedBefore })
    const loaded = loadAppState(storage)
    expect(loaded.status).toBe('loaded')
    expect(selectSavedGradeRecords(loaded.state)).toEqual([])
    expect(toPersistedState(loaded.state)).toEqual({ ...savedBefore, gradeRecords: [] })

    const graded = update(loaded.state, {
      type: 'lecture_quiz_submitted',
      lectureId,
      result: { ...quizResult, gradedAt: 9_000 },
    }).state
    const record = {
      component: 'lecture_quiz',
      lectureId,
      outcome: 'passed',
      gradedBy: 'api',
      gradedAt: 9_000,
    }
    expect(toPersistedState(graded).gradeRecords).toEqual([record])
    const reloaded = parseAppState(serializeAppState(toPersistedState(graded)))
    expect(
      reloaded.kind === 'ok' && selectSavedGradeRecords(hydrateAppState(reloaded.value))
    ).toEqual([record])

    const malformed = parseAppState(
      JSON.stringify({ ...savedBefore, gradeRecords: [{ component: 'postmortem' }] })
    )
    expect(malformed.kind === 'err' && malformed.error.reason).toBe('invalid_schema')
  })
})
