import type { ApiError } from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'
import type { Result } from '@sra/domain/result'

import type { ApiClient } from '../api/client'
import { initialAppState, update } from './reducer'
import { clearAppState, saveAppState, type StorageLike } from './storage'
import type { AppEffect, AppEvent, AppState } from './types'

export type TimerHandle = ReturnType<typeof setTimeout>

export type TimerApi = {
  readonly setTimeout: (callback: () => void, delayMs: number) => TimerHandle
  readonly clearTimeout: (handle: TimerHandle) => void
}

export type EffectScheduler = {
  readonly schedule: (key: string, delayMs: number, run: () => void) => void
  readonly cancel: (key: string) => void
  readonly cancelAll: () => void
}

const defaultTimerApi: TimerApi = {
  setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clearTimeout: (handle) => globalThis.clearTimeout(handle),
}

export const createTimerScheduler = (timers: TimerApi = defaultTimerApi): EffectScheduler => {
  const handles = new Map<string, TimerHandle>()

  const cancel = (key: string): void => {
    const existing = handles.get(key)
    if (existing !== undefined) {
      timers.clearTimeout(existing)
      handles.delete(key)
    }
  }

  return {
    schedule: (key, delayMs, run) => {
      cancel(key)
      const handle = timers.setTimeout(
        () => {
          handles.delete(key)
          run()
        },
        Math.max(0, delayMs)
      )
      handles.set(key, handle)
    },
    cancel,
    cancelAll: () => {
      for (const handle of handles.values()) {
        timers.clearTimeout(handle)
      }
      handles.clear()
    },
  }
}

const roomTickKey = (exerciseId: string): string => `room:${exerciseId}`

export type EffectEnv = {
  readonly api: ApiClient
  readonly storage: StorageLike | undefined
  readonly scheduler?: EffectScheduler
}

export type AppDispatch = (event: AppEvent) => void

const sessionFailure = (error: ApiError): AppEvent =>
  error.code === 'unauthorized' ? { type: 'session_absent' } : { type: 'session_failed', error }

const accountActionOutcome = (result: Result<unknown, ApiError>): AppEvent =>
  result.kind === 'ok' || result.error.code === 'unauthorized'
    ? { type: 'session_ended' }
    : { type: 'account_action_failed', error: result.error }

export const runAppEffect = async (
  effect: AppEffect,
  env: EffectEnv,
  dispatch: AppDispatch
): Promise<void> => {
  switch (effect.type) {
    case 'api_load_session': {
      const session = await env.api.getSession()
      if (session.kind === 'err') {
        dispatch(sessionFailure(session.error))
        return
      }
      const me = await env.api.getMe()
      dispatch(
        me.kind === 'ok'
          ? {
              type: 'session_loaded',
              learner: session.value.learner,
              github: session.value.github,
              grades: me.value.grades,
            }
          : sessionFailure(me.error)
      )
      return
    }
    case 'api_sign_out': {
      const result =
        effect.scope === 'all_devices' ? await env.api.logoutAll() : await env.api.logout()
      dispatch(accountActionOutcome(result))
      return
    }
    case 'api_delete_account': {
      const result = await env.api.deleteAccount({ confirmLogin: effect.confirmLogin })
      dispatch(accountActionOutcome(result))
      return
    }
    case 'api_start_attempt': {
      const result = await env.api.startAttempt(effect.exerciseId, effect.request)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'attempt_started',
              exerciseId: effect.exerciseId,
              mode: effect.request.mode,
              attempt: result.value,
            }
          : {
              type: 'attempt_request_failed',
              exerciseId: effect.exerciseId,
              error: result.error,
            }
      )
      return
    }
    case 'api_get_attempt': {
      const result = await env.api.getAttempt(effect.attemptId)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'attempt_loaded',
              exerciseId: effect.exerciseId,
              attempt: result.value,
            }
          : {
              type: 'attempt_request_failed',
              exerciseId: effect.exerciseId,
              error: result.error,
            }
      )
      return
    }
    case 'api_submit_attempt': {
      const result = await env.api.submitAttempt(effect.attemptId, effect.request)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'attempt_submitted',
              exerciseId: effect.exerciseId,
              attempt: result.value,
            }
          : {
              type: 'attempt_request_failed',
              exerciseId: effect.exerciseId,
              error: result.error,
            }
      )
      return
    }
    case 'api_list_alerts': {
      const result = await env.api.listAlerts(effect.attemptId)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'alerts_loaded',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              alerts: result.value.alerts,
            }
          : {
              type: 'alerts_load_failed',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              error: result.error,
            }
      )
      return
    }
    case 'api_acknowledge_alert': {
      const result = await env.api.acknowledgeAlert(effect.attemptId, effect.alertId)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'alert_acknowledged',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              alert: result.value,
            }
          : {
              type: 'alert_action_failed',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              alertId: effect.alertId,
              error: result.error,
            }
      )
      return
    }
    case 'api_silence_alert': {
      const result = await env.api.silenceAlert(effect.attemptId, effect.alertId, effect.request)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'alert_silenced',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              alert: result.value,
            }
          : {
              type: 'alert_action_failed',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              alertId: effect.alertId,
              error: result.error,
            }
      )
      return
    }
    case 'api_post_room_message': {
      const result = await env.api.postRoomMessage(effect.attemptId, effect.request)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'room_message_posted',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              message: result.value,
            }
          : {
              type: 'room_message_post_failed',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              error: result.error,
            }
      )
      return
    }
    case 'schedule_room_tick': {
      env.scheduler?.schedule(roomTickKey(effect.exerciseId), effect.delayMs, () => {
        dispatch({
          type: 'room_timeline_advanced',
          exerciseId: effect.exerciseId,
          attemptId: effect.attemptId,
          at: effect.fireAt,
        })
      })
      return
    }
    case 'cancel_room_tick': {
      env.scheduler?.cancel(roomTickKey(effect.exerciseId))
      return
    }
    case 'api_submit_postmortem': {
      const result = await env.api.submitPostmortem(effect.attemptId, effect.request)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'postmortem_checked',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              result: result.value,
            }
          : {
              type: 'debrief_request_failed',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              error: result.error,
            }
      )
      return
    }
    case 'api_submit_rematch': {
      const result = await env.api.submitRematch(effect.attemptId, effect.request)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'rematch_recorded',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              record: result.value,
            }
          : {
              type: 'debrief_request_failed',
              exerciseId: effect.exerciseId,
              attemptId: effect.attemptId,
              error: result.error,
            }
      )
      return
    }
    case 'api_get_prevention_status': {
      const result = await env.api.getPreventionStatus(effect.exerciseId)
      dispatch(
        result.kind === 'ok'
          ? {
              type: 'prevention_status_loaded',
              exerciseId: effect.exerciseId,
              prevention: result.value,
            }
          : { type: 'prevention_status_failed', exerciseId: effect.exerciseId, error: result.error }
      )
      return
    }
    case 'api_get_video_manifest': {
      const result = await env.api.getVideoManifest()
      dispatch(
        result.kind === 'ok'
          ? { type: 'video_manifest_loaded', entries: result.value.entries }
          : { type: 'video_manifest_failed', error: result.error }
      )
      return
    }
    case 'api_sign_playback': {
      const result = await env.api.signPlayback(effect.lectureId)
      dispatch(
        result.kind === 'ok'
          ? { type: 'lecture_playback_loaded', lectureId: effect.lectureId, playback: result.value }
          : { type: 'lecture_playback_failed', lectureId: effect.lectureId, error: result.error }
      )
      return
    }
    case 'api_submit_lecture_quiz': {
      const result = await env.api.submitLectureQuiz(effect.lectureId, effect.request)
      dispatch(
        result.kind === 'ok'
          ? { type: 'lecture_quiz_submitted', lectureId: effect.lectureId, result: result.value }
          : { type: 'lecture_quiz_submit_failed', lectureId: effect.lectureId, error: result.error }
      )
      return
    }
    case 'storage_save': {
      const saved = saveAppState(env.storage, effect.snapshot)
      if (saved.kind === 'err') {
        dispatch({ type: 'storage_save_failed', message: saved.error })
      }
      return
    }
    case 'storage_clear': {
      env.scheduler?.cancelAll()
      clearAppState(env.storage)
      return
    }
    default:
      return assertNever(effect)
  }
}

export const runAppEffects = async (
  effects: readonly AppEffect[],
  env: EffectEnv,
  dispatch: AppDispatch
): Promise<void> => {
  await Promise.all(effects.map((effect) => runAppEffect(effect, env, dispatch)))
}

export type AppRuntimeOptions = {
  readonly env: EffectEnv
  readonly initialState?: AppState
  readonly onEvent?: (event: AppEvent) => void
}

export type AppRuntime = {
  readonly getState: () => AppState
  readonly dispatch: (event: AppEvent) => Promise<void>
  readonly subscribe: (listener: () => void) => () => void
}

export const createAppRuntime = (options: AppRuntimeOptions): AppRuntime => {
  let state = options.initialState ?? initialAppState()
  const listeners = new Set<() => void>()

  const notify = (): void => {
    for (const listener of listeners) listener()
  }

  const dispatch = async (event: AppEvent): Promise<void> => {
    options.onEvent?.(event)
    const { state: nextState, effects } = update(state, event)
    if (nextState !== state) {
      state = nextState
      notify()
    }
    if (effects.length === 0) return

    const followUps: Promise<void>[] = []
    await runAppEffects(effects, options.env, (nextEvent) => {
      followUps.push(dispatch(nextEvent))
    })
    await Promise.all(followUps)
  }

  return {
    getState: () => state,
    dispatch,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
