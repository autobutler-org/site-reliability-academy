import { loadOutline } from '@sra/content/outline'
import { isModuleUnlocked, standing } from '@sra/domain/course'
import { parseAttemptId, parseExerciseId } from '@sra/domain/ids'
import { err } from '@sra/domain/result'
import { describe, expect, it } from 'vitest'

import type { ApiClient } from '../api/client'
import { createMemoryApiClient } from '../api/memory'
import { PROGRESS_KEY } from '../progress/progress'
import { createAppRuntime, runAppEffect } from './interpreter'
import { APP_STATE_KEY } from './persistence'
import { initialAppState, replayAppEvents } from './reducer'
import { getExerciseState, selectActiveAttempt } from './selectors'
import { loadAppState, type StorageLike } from './storage'
import type { AppEvent } from './types'

const must = <T>(
  result: { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'err' }
): T => {
  if (result.kind === 'ok') return result.value
  throw new Error('Expected ok fixture')
}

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

describe('application effect interpreter and runtime', () => {
  it('runs session, start, restart, get, and submit effects against the in-memory ApiClient and replays identically', async () => {
    const outline = must(loadOutline())
    const firstModule = outline.acts[0]?.modules[0]
    const secondModule = outline.acts[0]?.modules[1]
    if (!firstModule || !secondModule) {
      throw new Error('Expected at least two modules in course outline')
    }
    const exerciseId = firstModule.outage.id

    const api = createMemoryApiClient()
    const storage = createFakeStorage()
    const recordedEvents: AppEvent[] = []
    let notifications = 0

    const runtime = createAppRuntime({
      env: { api, storage },
      onEvent: (event) => {
        recordedEvents.push(event)
      },
    })
    const unsubscribe = runtime.subscribe(() => {
      notifications += 1
    })

    await runtime.dispatch({ type: 'session_requested' })
    expect(runtime.getState().session.status).toBe('ready')
    expect(isModuleUnlocked(outline, runtime.getState().grades, secondModule.id)).toBe(false)

    await runtime.dispatch({
      type: 'draft_note_changed',
      exerciseId,
      note: 'Captured failing readiness probe',
    })
    await runtime.dispatch({ type: 'attempt_start_requested', exerciseId })

    const firstAttempt = selectActiveAttempt(runtime.getState(), exerciseId)
    expect(firstAttempt?.state.status).toBe('running')

    await runtime.dispatch({ type: 'attempt_restart_requested', exerciseId })
    const restartedAttempt = selectActiveAttempt(runtime.getState(), exerciseId)
    expect(restartedAttempt?.state.status).toBe('running')
    expect(restartedAttempt?.id).not.toBe(firstAttempt?.id)
    expect(restartedAttempt?.state.variant).not.toBe(firstAttempt?.state.variant)
    expect(getExerciseState(runtime.getState(), exerciseId).history).toEqual(
      firstAttempt ? [firstAttempt] : []
    )
    expect(getExerciseState(runtime.getState(), exerciseId).draftNote).toBe(
      'Captured failing readiness probe'
    )

    if (!restartedAttempt) throw new Error('Expected restarted attempt')
    await runtime.dispatch({
      type: 'attempt_load_requested',
      exerciseId,
      attemptId: restartedAttempt.id,
    })
    expect(selectActiveAttempt(runtime.getState(), exerciseId)).toEqual(restartedAttempt)

    await runtime.dispatch({ type: 'attempt_submit_requested', exerciseId })
    const graded = selectActiveAttempt(runtime.getState(), exerciseId)
    expect(graded?.state.status).toBe('graded')
    expect(standing(runtime.getState().grades, exerciseId)).toEqual({ status: 'passed' })
    expect(isModuleUnlocked(outline, runtime.getState().grades, secondModule.id)).toBe(true)

    unsubscribe()
    const countBefore = notifications
    await runtime.dispatch({
      type: 'clock_preference_changed',
      exerciseId,
      preference: 'untimed',
    })
    expect(notifications).toBe(countBefore)

    const replayed = replayAppEvents(initialAppState(), recordedEvents)
    expect(replayed).toEqual(runtime.getState())

    const reloaded = loadAppState(storage)
    expect(reloaded.status).toBe('loaded')
    expect(reloaded.state).toEqual(runtime.getState())
  })

  it('dispatches API errors cleanly and reports storage write failures', async () => {
    const unknownExercise = must(parseExerciseId('ex-does-not-exist'))
    const unknownAttempt = must(parseAttemptId('attempt-999'))

    const failingApi: ApiClient = {
      ...createMemoryApiClient(),
      getMe: async () => err({ code: 'unauthorized', message: 'Sign in required' }),
      startAttempt: async () => err({ code: 'not_found', message: 'Exercise missing' }),
      getAttempt: async () => err({ code: 'not_found', message: 'Attempt missing' }),
      submitAttempt: async () => err({ code: 'conflict', message: 'Already graded' }),
    }
    const failingStorage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('storage full')
      },
      removeItem: () => {},
    }

    const runtime = createAppRuntime({
      env: { api: failingApi, storage: failingStorage },
    })

    await runtime.dispatch({ type: 'session_requested' })
    expect(runtime.getState().session).toEqual({
      status: 'error',
      error: { code: 'unauthorized', message: 'Sign in required' },
    })

    await runtime.dispatch({ type: 'attempt_start_requested', exerciseId: unknownExercise })
    expect(getExerciseState(runtime.getState(), unknownExercise).lastError).toEqual({
      source: 'api',
      error: { code: 'not_found', message: 'Exercise missing' },
    })

    await runtime.dispatch({
      type: 'attempt_load_requested',
      exerciseId: unknownExercise,
      attemptId: unknownAttempt,
    })
    expect(getExerciseState(runtime.getState(), unknownExercise).lastError).toEqual({
      source: 'api',
      error: { code: 'not_found', message: 'Attempt missing' },
    })

    const dispatched: AppEvent[] = []
    await runAppEffect(
      {
        type: 'api_submit_attempt',
        exerciseId: unknownExercise,
        attemptId: unknownAttempt,
        request: { note: '' },
      },
      { api: failingApi, storage: failingStorage },
      (event) => {
        dispatched.push(event)
      }
    )
    expect(dispatched).toEqual([
      {
        type: 'attempt_request_failed',
        exerciseId: unknownExercise,
        error: { code: 'conflict', message: 'Already graded' },
      },
    ])

    await runtime.dispatch({
      type: 'draft_note_changed',
      exerciseId: unknownExercise,
      note: 'Triggers failing write',
    })
    expect(runtime.getState().storage).toEqual({
      status: 'save_failed',
      message: 'storage full',
    })
  })

  it('clears only sra:app:v1 on app_reset without touching sra:progress:v1', async () => {
    const existingProgress = JSON.stringify({
      version: 1,
      lessons: { 'inkwell-boxes': { checked: ['x'], completedAt: '2026-11-20T10:00:00.000Z' } },
    })
    const storage = createFakeStorage({ [PROGRESS_KEY]: existingProgress })
    const runtime = createAppRuntime({
      env: { api: createMemoryApiClient(), storage },
    })

    await runtime.dispatch({ type: 'session_requested' })
    expect(storage.data[APP_STATE_KEY]).toBeDefined()

    await runtime.dispatch({ type: 'app_reset' })
    expect(storage.data[APP_STATE_KEY]).toBeUndefined()
    expect(storage.data[PROGRESS_KEY]).toBe(existingProgress)
    expect(runtime.getState()).toEqual(initialAppState())
  })
})
