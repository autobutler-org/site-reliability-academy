import { loadOutline } from '@sra/content/outline'
import { isModuleUnlocked, standing } from '@sra/domain/course'
import { parseAttemptId, parseExerciseId } from '@sra/domain/ids'
import { err } from '@sra/domain/result'
import { describe, expect, it } from 'vitest'

import type { ApiClient } from '../api/client'
import { createMemoryApiClient } from '../api/memory'
import { PROGRESS_KEY } from '../progress/progress'
import {
  createAppRuntime,
  createTimerScheduler,
  runAppEffect,
  type TimerApi,
  type TimerHandle,
} from './interpreter'
import { APP_STATE_KEY } from './persistence'
import { initialAppState, replayAppEvents } from './reducer'
import {
  getExerciseState,
  selectActiveAttempt,
  selectIncidentTimeline,
  selectLatestStatusUpdate,
} from './selectors'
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
    expect(runtime.getState().session.status).toBe('signed_in')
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
    expect(reloaded.state).toEqual({ ...runtime.getState(), session: { status: 'anonymous' } })
  })

  it('loads the session without the CSRF token, and reads no session as anonymous', async () => {
    const api = createMemoryApiClient()
    const runtime = createAppRuntime({ env: { api, storage: createFakeStorage() } })

    await runtime.dispatch({ type: 'session_requested' })
    const session = runtime.getState().session
    expect(session).toMatchObject({
      status: 'signed_in',
      github: { login: 'local-learner' },
      action: { status: 'idle' },
    })
    expect(JSON.stringify(runtime.getState())).not.toContain('csrf')

    await api.logout()
    const signedOut = createAppRuntime({ env: { api, storage: createFakeStorage() } })
    await signedOut.dispatch({ type: 'session_requested' })
    expect(signedOut.getState().session).toEqual({ status: 'anonymous' })

    const halfLoaded = createAppRuntime({
      env: {
        api: {
          ...createMemoryApiClient(),
          getMe: async () => err({ code: 'unauthorized', message: 'Sign in required' }),
        },
        storage: undefined,
      },
    })
    await halfLoaded.dispatch({ type: 'session_requested' })
    expect(halfLoaded.getState().session).toEqual({ status: 'anonymous' })
  })

  it.each([
    { name: 'sign-out', event: { type: 'sign_out_requested', scope: 'this_device' } },
    {
      name: 'sign-out of all devices',
      event: { type: 'sign_out_requested', scope: 'all_devices' },
    },
    {
      name: 'account deletion',
      event: { type: 'account_delete_requested', confirmLogin: 'local-learner' },
    },
  ] as const)(
    'ends the session on $name, clearing sra:app:v1 and leaving sra:progress:v1 alone',
    async ({ event }) => {
      const api = createMemoryApiClient()
      const storage = createFakeStorage({ [PROGRESS_KEY]: '{"version":1,"lessons":{}}' })
      const runtime = createAppRuntime({ env: { api, storage } })

      await runtime.dispatch({ type: 'session_requested' })
      expect(storage.data[APP_STATE_KEY]).toBeDefined()

      await runtime.dispatch(event)

      expect(runtime.getState()).toEqual(initialAppState())
      expect(storage.data[APP_STATE_KEY]).toBeUndefined()
      expect(storage.data[PROGRESS_KEY]).toBe('{"version":1,"lessons":{}}')
      expect(await api.getSession()).toEqual({
        kind: 'err',
        error: { code: 'unauthorized', message: 'Sign in required' },
      })
    }
  )

  it('keeps the session when an account action fails, and ends it when the API says it is gone', async () => {
    const offline = { code: 'network', message: 'offline' } as const
    const failing: ApiClient = {
      ...createMemoryApiClient(),
      logout: async () => err(offline),
      logoutAll: async () => err({ code: 'unauthorized', message: 'Sign in required' }),
      deleteAccount: async () => err(offline),
    }
    const runtime = createAppRuntime({ env: { api: failing, storage: undefined } })
    await runtime.dispatch({ type: 'session_requested' })

    await runtime.dispatch({ type: 'sign_out_requested', scope: 'this_device' })
    expect(runtime.getState().session).toMatchObject({
      status: 'signed_in',
      action: { status: 'failed', action: 'sign_out', error: offline },
    })

    await runtime.dispatch({ type: 'account_delete_requested', confirmLogin: 'local-learner' })
    expect(runtime.getState().session).toMatchObject({
      status: 'signed_in',
      action: { status: 'failed', action: 'delete_account', error: offline },
    })

    await runtime.dispatch({ type: 'sign_out_requested', scope: 'all_devices' })
    expect(runtime.getState().session).toEqual({ status: 'anonymous' })
  })

  it('dispatches API errors cleanly and reports storage write failures', async () => {
    const unknownExercise = must(parseExerciseId('ex-does-not-exist'))
    const unknownAttempt = must(parseAttemptId('attempt-999'))

    const failingApi: ApiClient = {
      ...createMemoryApiClient(),
      getSession: async () => err({ code: 'server_error', message: 'Session store down' }),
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
      error: { code: 'server_error', message: 'Session store down' },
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

  it('schedules and cancels incident room stakeholder ticks through the interpreter and persists room posts', async () => {
    const exerciseId = must(parseExerciseId('practice-room-1'))

    let nextTimerId = 1
    const scheduled = new Map<number, { readonly delayMs: number; readonly callback: () => void }>()
    const fakeTimers: TimerApi = {
      setTimeout: (callback, delayMs) => {
        const id = nextTimerId
        nextTimerId += 1
        scheduled.set(id, { delayMs, callback })
        // Numeric handle cast to TimerHandle for deterministic unit test timer map
        return id as unknown as TimerHandle
      },
      clearTimeout: (handle) => {
        scheduled.delete(handle as unknown as number)
      },
    }
    const scheduler = createTimerScheduler(fakeTimers)

    let now = 1_700_000_000_000
    const api = createMemoryApiClient({
      now: () => now,
      exercises: [
        {
          id: exerciseId,
          policy: { pressure: 'practice' },
          variants: ['variant-a', 'variant-b'],
        },
      ],
    })
    const storage = createFakeStorage()
    const recordedEvents: AppEvent[] = []
    const runtime = createAppRuntime({
      env: { api, storage, scheduler },
      onEvent: (event) => {
        recordedEvents.push(event)
      },
    })

    await runtime.dispatch({ type: 'attempt_start_requested', exerciseId })
    // Practice starts with scripted stakeholders off by default
    expect(scheduled.size).toBe(0)

    await runtime.dispatch({ type: 'stakeholders_toggled', exerciseId, enabled: true, at: now })
    expect(scheduled.size).toBe(1)
    const firstEntry = [...scheduled.values()][0]
    expect(firstEntry?.delayMs).toBe(60_000)

    // Pausing cancels the scheduled stakeholder timer
    now += 20_000
    await runtime.dispatch({ type: 'attempt_paused', exerciseId, at: now })
    expect(scheduled.size).toBe(0)

    // Resuming reschedules the remaining 40s delay
    now += 30_000
    await runtime.dispatch({ type: 'attempt_resumed', exerciseId, at: now })
    expect(scheduled.size).toBe(1)
    const resumedPair = [...scheduled.entries()][0]
    expect(resumedPair?.[1].delayMs).toBe(40_000)

    // Firing the timer advances the timeline through the reducer and schedules the next beat
    if (resumedPair) {
      scheduled.delete(resumedPair[0])
      resumedPair[1].callback()
    }
    await Promise.resolve()
    const afterFirstTick = selectIncidentTimeline(getExerciseState(runtime.getState(), exerciseId))
    expect(
      afterFirstTick.some((m) => m.sender.kind === 'stakeholder' && m.sender.name === 'Morgan Diaz')
    ).toBe(true)
    expect(scheduled.size).toBe(1)

    // Posting a status-page update persists via ApiClient and cancels remaining nudges
    now += 5_000
    await runtime.dispatch({
      type: 'room_message_post_requested',
      exerciseId,
      body: 'Investigating elevated error rates on checkout.',
      statusUpdate: { status: 'investigating' },
    })
    expect(scheduled.size).toBe(0)
    expect(
      selectLatestStatusUpdate(getExerciseState(runtime.getState(), exerciseId))?.statusUpdate
    ).toEqual({ status: 'investigating' })

    const attempt = selectActiveAttempt(runtime.getState(), exerciseId)
    if (!attempt) throw new Error('Expected active attempt')
    const fromApi = await api.getAttempt(attempt.id)
    expect(
      fromApi.kind === 'ok' &&
        fromApi.value.state.status === 'running' &&
        fromApi.value.state.messages[0]?.statusUpdate
    ).toEqual({ status: 'investigating' })

    // Replaying recorded events reproduces the exact state
    expect(replayAppEvents(initialAppState(), recordedEvents)).toEqual(runtime.getState())

    // Posting failure dispatches room_message_post_failed cleanly
    const failingApi: ApiClient = {
      ...api,
      postRoomMessage: async () => err({ code: 'network', message: 'Room offline' }),
    }
    const failingDispatched: AppEvent[] = []
    await runAppEffect(
      {
        type: 'api_post_room_message',
        exerciseId,
        attemptId: attempt.id,
        request: { body: 'Update' },
      },
      { api: failingApi, storage: undefined },
      (event) => {
        failingDispatched.push(event)
      }
    )
    expect(failingDispatched).toEqual([
      {
        type: 'room_message_post_failed',
        exerciseId,
        attemptId: attempt.id,
        error: { code: 'network', message: 'Room offline' },
      },
    ])

    // Resetting clears all timers
    await runtime.dispatch({ type: 'app_reset' })
    expect(scheduled.size).toBe(0)
  })
})
