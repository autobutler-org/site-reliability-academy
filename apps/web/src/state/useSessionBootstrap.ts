import { useEffect } from 'react'

import type { AppDispatch } from './interpreter'

export function useSessionBootstrap(dispatch: AppDispatch, enabled: boolean): void {
  useEffect(() => {
    if (enabled) dispatch({ type: 'session_requested' })
  }, [dispatch, enabled])
}
