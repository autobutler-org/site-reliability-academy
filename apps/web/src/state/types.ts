import type { AttemptEvent, InvalidTransition } from '@sra/domain/attempt'
import type {
  Alert,
  AlertId,
  ApiError,
  Attempt,
  AttemptId,
  ExerciseId,
  GitHubIdentity,
  Grade,
  Learner,
  SilenceAlertRequest,
  StartAttemptRequest,
  SubmitAttemptRequest,
} from '@sra/domain/contract'
import type { ParseIssue } from '@sra/domain/parse'

export type ClockPreference = 'timed' | 'untimed'

export type AlertFilter = 'firing' | 'acknowledged' | 'silenced' | 'resolved' | 'all'

export type AlertSyncStatus = { readonly status: 'idle' } | { readonly status: 'loading' }

export type AlertActionKind = 'ack' | 'silence'

export type PendingAlertAction = {
  readonly alertId: AlertId
  readonly kind: AlertActionKind
}

export type ExerciseAlertsState = {
  readonly sync: AlertSyncStatus
  readonly pendingActions: readonly PendingAlertAction[]
  readonly error: ApiError | null
}

export type PauseState =
  | { readonly status: 'running'; readonly totalPausedMs: number }
  | {
      readonly status: 'paused'
      readonly pausedAt: number
      readonly totalPausedMs: number
    }

export type ExercisePhase =
  | { readonly status: 'idle' }
  | { readonly status: 'starting'; readonly previous: Attempt | null }
  | { readonly status: 'active'; readonly attempt: Attempt; readonly pause: PauseState }
  | { readonly status: 'restarting'; readonly attempt: Attempt; readonly pause: PauseState }
  | { readonly status: 'submitting'; readonly attempt: Attempt; readonly pause: PauseState }
  | {
      readonly status: 'loading'
      readonly attemptId: AttemptId
      readonly previous: Attempt | null
    }

export type ExerciseError =
  | { readonly source: 'api'; readonly error: ApiError }
  | { readonly source: 'transition'; readonly error: InvalidTransition }

export type ExerciseState = {
  readonly exerciseId: ExerciseId
  readonly phase: ExercisePhase
  readonly history: readonly Attempt[]
  readonly draftNote: string
  readonly clockPreference: ClockPreference
  readonly lastError: ExerciseError | null
  readonly alerts: ExerciseAlertsState
}

export type SignOutScope = 'this_device' | 'all_devices'

export type AccountAction = 'sign_out' | 'sign_out_all' | 'delete_account'

export type AccountActionState =
  | { readonly status: 'idle' }
  | { readonly status: 'pending'; readonly action: AccountAction }
  | { readonly status: 'failed'; readonly action: AccountAction; readonly error: ApiError }

export type SessionState =
  | { readonly status: 'anonymous' }
  | { readonly status: 'loading' }
  | {
      readonly status: 'signed_in'
      readonly learner: Learner
      readonly github: GitHubIdentity
      readonly action: AccountActionState
    }
  | { readonly status: 'error'; readonly error: ApiError }

export type PersistenceError =
  | { readonly reason: 'invalid_json' }
  | { readonly reason: 'invalid_schema'; readonly issues: readonly ParseIssue[] }
  | { readonly reason: 'unsupported_version'; readonly version: number }
  | {
      readonly reason: 'migration_failed'
      readonly fromVersion: number
      readonly message: string
    }

export type StorageStatus =
  | { readonly status: 'ok' }
  | { readonly status: 'discarded_on_load'; readonly reason: PersistenceError['reason'] }
  | { readonly status: 'save_failed'; readonly message: string }

export type AppState = {
  readonly session: SessionState
  readonly grades: readonly Grade[]
  readonly exercises: readonly ExerciseState[]
  readonly storage: StorageStatus
}

export type PersistedExercise = {
  readonly exerciseId: ExerciseId
  readonly attempt: Attempt | null
  readonly history: readonly Attempt[]
  readonly draftNote: string
  readonly clockPreference: ClockPreference
  readonly pause: PauseState
}

export type PersistedAppState = {
  readonly version: 2
  readonly learner: Learner | null
  readonly grades: readonly Grade[]
  readonly exercises: readonly PersistedExercise[]
}

export type AppEvent =
  | { readonly type: 'session_requested' }
  | {
      readonly type: 'session_loaded'
      readonly learner: Learner
      readonly github: GitHubIdentity
      readonly grades: readonly Grade[]
    }
  | { readonly type: 'session_absent' }
  | { readonly type: 'session_failed'; readonly error: ApiError }
  | { readonly type: 'session_error_dismissed' }
  | { readonly type: 'sign_out_requested'; readonly scope: SignOutScope }
  | { readonly type: 'account_delete_requested'; readonly confirmLogin: string }
  | { readonly type: 'account_action_failed'; readonly error: ApiError }
  | { readonly type: 'account_action_error_dismissed' }
  | { readonly type: 'session_ended' }
  | { readonly type: 'attempt_start_requested'; readonly exerciseId: ExerciseId }
  | { readonly type: 'attempt_restart_requested'; readonly exerciseId: ExerciseId }
  | {
      readonly type: 'attempt_started'
      readonly exerciseId: ExerciseId
      readonly mode: StartAttemptRequest['mode']
      readonly attempt: Attempt
    }
  | {
      readonly type: 'attempt_load_requested'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
    }
  | {
      readonly type: 'attempt_loaded'
      readonly exerciseId: ExerciseId
      readonly attempt: Attempt
    }
  | { readonly type: 'attempt_submit_requested'; readonly exerciseId: ExerciseId }
  | {
      readonly type: 'attempt_submitted'
      readonly exerciseId: ExerciseId
      readonly attempt: Attempt
    }
  | {
      readonly type: 'attempt_request_failed'
      readonly exerciseId: ExerciseId
      readonly error: ApiError
    }
  | {
      readonly type: 'attempt_domain_event'
      readonly exerciseId: ExerciseId
      readonly event: AttemptEvent
    }
  | { readonly type: 'attempt_paused'; readonly exerciseId: ExerciseId; readonly at: number }
  | { readonly type: 'attempt_resumed'; readonly exerciseId: ExerciseId; readonly at: number }
  | {
      readonly type: 'draft_note_changed'
      readonly exerciseId: ExerciseId
      readonly note: string
    }
  | {
      readonly type: 'clock_preference_changed'
      readonly exerciseId: ExerciseId
      readonly preference: ClockPreference
    }
  | { readonly type: 'exercise_error_dismissed'; readonly exerciseId: ExerciseId }
  | { readonly type: 'alerts_load_requested'; readonly exerciseId: ExerciseId }
  | {
      readonly type: 'alerts_loaded'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly alerts: readonly Alert[]
    }
  | {
      readonly type: 'alerts_load_failed'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly error: ApiError
    }
  | {
      readonly type: 'alert_ack_requested'
      readonly exerciseId: ExerciseId
      readonly alertId: AlertId
    }
  | {
      readonly type: 'alert_acknowledged'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly alert: Alert
    }
  | {
      readonly type: 'alert_silence_requested'
      readonly exerciseId: ExerciseId
      readonly alertId: AlertId
      readonly durationMs: number
      readonly reason: string
    }
  | {
      readonly type: 'alert_silenced'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly alert: Alert
    }
  | {
      readonly type: 'alert_action_failed'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly alertId: AlertId
      readonly error: ApiError
    }
  | { readonly type: 'alerts_error_dismissed'; readonly exerciseId: ExerciseId }
  | { readonly type: 'storage_save_failed'; readonly message: string }
  | { readonly type: 'app_reset' }

export type AppEffect =
  | { readonly type: 'api_load_session' }
  | { readonly type: 'api_sign_out'; readonly scope: SignOutScope }
  | { readonly type: 'api_delete_account'; readonly confirmLogin: string }
  | {
      readonly type: 'api_start_attempt'
      readonly exerciseId: ExerciseId
      readonly request: StartAttemptRequest
    }
  | {
      readonly type: 'api_get_attempt'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
    }
  | {
      readonly type: 'api_submit_attempt'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly request: SubmitAttemptRequest
    }
  | {
      readonly type: 'api_list_alerts'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
    }
  | {
      readonly type: 'api_acknowledge_alert'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly alertId: AlertId
    }
  | {
      readonly type: 'api_silence_alert'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly alertId: AlertId
      readonly request: SilenceAlertRequest
    }
  | {
      readonly type: 'storage_save'
      readonly snapshot: PersistedAppState
    }
  | { readonly type: 'storage_clear' }

export type UpdateResult = {
  readonly state: AppState
  readonly effects: readonly AppEffect[]
}
