import { useCallback, useEffect, useReducer, useRef, useState } from 'react'

import { assertNever } from '@sra/domain/exhaustive'

import type { ApiClient } from '../api/client'
import {
  createTimerScheduler,
  runAppEffects,
  type AppDispatch,
  type EffectScheduler,
} from './interpreter'
import { update } from './reducer'
import { loadAppState, type LoadAppStateOptions, type StorageLike } from './storage'
import type { AppEffect, AppEvent, AppState } from './types'

type EffectBatch = {
  readonly id: number
  readonly effects: readonly AppEffect[]
}

type RuntimeState = {
  readonly app: AppState
  readonly nextBatchId: number
  readonly pending: readonly EffectBatch[]
}

type RuntimeAction =
  | { readonly kind: 'event'; readonly event: AppEvent }
  | { readonly kind: 'ack'; readonly upToId: number }

const reduceRuntime = (current: RuntimeState, action: RuntimeAction): RuntimeState => {
  switch (action.kind) {
    case 'event': {
      const { state, effects } = update(current.app, action.event)
      if (effects.length === 0) {
        return state === current.app ? current : { ...current, app: state }
      }
      return {
        app: state,
        nextBatchId: current.nextBatchId + 1,
        pending: [...current.pending, { id: current.nextBatchId, effects }],
      }
    }
    case 'ack': {
      const remaining = current.pending.filter((batch) => batch.id > action.upToId)
      return remaining.length === current.pending.length
        ? current
        : { ...current, pending: remaining }
    }
    default:
      return assertNever(action)
  }
}

export type UseAppStateRuntimeOptions = {
  readonly api: ApiClient
  readonly storage?: StorageLike
  readonly scheduler?: EffectScheduler
  readonly initialState?: AppState
  readonly loadOptions?: LoadAppStateOptions
}

export type UseAppStateRuntimeResult = {
  readonly state: AppState
  readonly dispatch: AppDispatch
}

export function useAppStateRuntime(options: UseAppStateRuntimeOptions): UseAppStateRuntimeResult {
  const [runtime, rawDispatch] = useReducer(reduceRuntime, options, (init): RuntimeState => ({
    app: init.initialState ?? loadAppState(init.storage, init.loadOptions).state,
    nextBatchId: 1,
    pending: [],
  }))

  const mountedRef = useRef(true)
  const lastExecutedIdRef = useRef(0)
  const [defaultScheduler] = useState<EffectScheduler>(() => createTimerScheduler())
  const activeScheduler = options.scheduler ?? defaultScheduler

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      activeScheduler.cancelAll()
    }
  }, [activeScheduler])

  const dispatch = useCallback<AppDispatch>((event) => {
    if (!mountedRef.current) return
    rawDispatch({ kind: 'event', event })
  }, [])

  useEffect(() => {
    const ready = runtime.pending.filter((batch) => batch.id > lastExecutedIdRef.current)
    if (ready.length === 0) return

    const maxId = ready[ready.length - 1]?.id ?? lastExecutedIdRef.current
    lastExecutedIdRef.current = maxId
    rawDispatch({ kind: 'ack', upToId: maxId })

    const env = { api: options.api, storage: options.storage, scheduler: activeScheduler }
    for (const batch of ready) {
      void runAppEffects(batch.effects, env, dispatch)
    }
  }, [runtime.pending, options.api, options.storage, activeScheduler, dispatch])

  return { state: runtime.app, dispatch }
}
