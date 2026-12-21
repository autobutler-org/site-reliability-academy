import { err, ok, type Result } from '@sra/domain/result'

import {
  APP_STATE_KEY,
  APP_STATE_MIGRATIONS,
  hydrateAppState,
  parseAppState,
  serializeAppState,
  type MigrationStep,
} from './persistence'
import { initialAppState } from './reducer'
import type { AppState, PersistedAppState, PersistenceError } from './types'

export type StorageLike = {
  readonly getItem: (key: string) => string | null
  readonly setItem: (key: string, value: string) => void
  readonly removeItem: (key: string) => void
}

export type LoadAppStateOptions = {
  readonly migrations?: readonly MigrationStep[]
}

export type LoadAppStateResult =
  | { readonly status: 'empty'; readonly state: AppState }
  | { readonly status: 'loaded'; readonly state: AppState }
  | {
      readonly status: 'discarded'
      readonly state: AppState
      readonly error: PersistenceError
    }

const errorMessage = (cause: unknown, fallback: string): string =>
  cause instanceof Error && cause.message.length > 0 ? cause.message : fallback

export const loadAppState = (
  storage: StorageLike | undefined,
  options: LoadAppStateOptions = {}
): LoadAppStateResult => {
  if (!storage) return { status: 'empty', state: initialAppState() }

  let raw: string | null
  try {
    raw = storage.getItem(APP_STATE_KEY)
  } catch {
    return { status: 'empty', state: initialAppState() }
  }

  if (raw === null || raw.length === 0) {
    return { status: 'empty', state: initialAppState() }
  }

  const parsed = parseAppState(raw, options.migrations ?? APP_STATE_MIGRATIONS)
  if (parsed.kind === 'ok') {
    return { status: 'loaded', state: hydrateAppState(parsed.value) }
  }

  try {
    storage.setItem(`${APP_STATE_KEY}:discarded`, raw)
  } catch {
    // Discard backup is best-effort when storage rejects writes.
  }

  return {
    status: 'discarded',
    state: {
      ...initialAppState(),
      storage: { status: 'discarded_on_load', reason: parsed.error.reason },
    },
    error: parsed.error,
  }
}

export const saveAppState = (
  storage: StorageLike | undefined,
  snapshot: PersistedAppState
): Result<void, string> => {
  if (!storage) return ok(undefined)
  try {
    storage.setItem(APP_STATE_KEY, serializeAppState(snapshot))
    return ok(undefined)
  } catch (cause) {
    return err(errorMessage(cause, 'Could not write application state to storage'))
  }
}

export const clearAppState = (storage: StorageLike | undefined): void => {
  try {
    storage?.removeItem(APP_STATE_KEY)
  } catch {
    // Clearing storage is best-effort in restricted browser modes.
  }
}

export const browserStorage = (): StorageLike | undefined => {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}
