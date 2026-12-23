import { useMemo, type ReactNode } from 'react'

import { useApi } from '../api/useApi'
import { AppStateContext } from './appStateContext'
import type { EffectScheduler } from './interpreter'
import type { LoadAppStateOptions, StorageLike } from './storage'
import type { AppState } from './types'
import { useAppStateRuntime } from './useAppStateRuntime'
import { useSessionBootstrap } from './useSessionBootstrap'

export type AppStateProviderProps = {
  readonly storage?: StorageLike
  readonly scheduler?: EffectScheduler
  readonly initialState?: AppState
  readonly loadOptions?: LoadAppStateOptions
  readonly bootstrapSession?: boolean
  readonly children: ReactNode
}

export function AppStateProvider({
  storage,
  scheduler,
  initialState,
  loadOptions,
  bootstrapSession = false,
  children,
}: AppStateProviderProps) {
  const api = useApi()
  const { state, dispatch } = useAppStateRuntime({
    api,
    storage,
    scheduler,
    initialState,
    loadOptions,
  })
  useSessionBootstrap(dispatch, bootstrapSession)
  const value = useMemo(() => ({ state, dispatch }), [state, dispatch])

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}
