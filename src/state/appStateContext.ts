import { createContext } from 'react'

import type { AppDispatch } from './interpreter'
import type { AppState } from './types'

export type AppStateContextValue = {
  readonly state: AppState
  readonly dispatch: AppDispatch
}

export const AppStateContext = createContext<AppStateContextValue | undefined>(undefined)
