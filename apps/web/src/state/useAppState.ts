import { useContext } from 'react'

import { AppStateContext } from './appStateContext'
import type { AppDispatch } from './interpreter'
import type { AppState } from './types'

export function useAppState(): AppState {
  const value = useContext(AppStateContext)
  if (!value) throw new Error('useAppState needs an <AppStateProvider>')
  return value.state
}

export function useAppDispatch(): AppDispatch {
  const value = useContext(AppStateContext)
  if (!value) throw new Error('useAppDispatch needs an <AppStateProvider>')
  return value.dispatch
}
