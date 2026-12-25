import type { AttemptEvent, InvalidTransition, PagingWindow } from '@sra/domain/attempt'
import type {
  Alert,
  AlertId,
  ApiError,
  Attempt,
  AttemptId,
  ExerciseId,
  GitHubIdentity,
  Grade,
  GradeRecord,
  Learner,
  LectureId,
  LectureQuizChoice,
  LectureQuizResult,
  Message,
  PostmortemCheckResult,
  PostmortemSubmission,
  PostRoomMessageRequest,
  PreventionStatus,
  RematchRecord,
  RematchSubmission,
  SignedPlaybackResponse,
  SilenceAlertRequest,
  StartAttemptRequest,
  StatusPageUpdate,
  SubmitAttemptRequest,
  SubmitLectureQuizRequest,
  VariantChoice,
  VideoManifestEntry,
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

export type RoomPostStatus = { readonly status: 'idle' } | { readonly status: 'posting' }

export type ExerciseRoomState = {
  readonly post: RoomPostStatus
  readonly error: ApiError | null
  readonly scriptedMessages: readonly Message[]
  readonly firedBeatIds: readonly string[]
  readonly symptomCleared: boolean
}

export type PostmortemTimelineDraft = {
  readonly minutesIn: number
  readonly description: string
}

export type PostmortemDraft = {
  readonly summary: string
  readonly impact: string
  readonly timeline: readonly PostmortemTimelineDraft[]
  readonly contributingFactors: readonly string[]
  readonly actionItems: readonly string[]
  readonly commitSha: string
  readonly handoffNote: string
}

export type PostmortemSection =
  'summary' | 'impact' | 'timeline' | 'contributingFactors' | 'actionItems' | 'handoffNote'

export type BlameFinding = {
  readonly section: PostmortemSection
  readonly phrase: string
}

export type DebriefActionItem = {
  readonly description: string
  readonly status: 'open' | 'done'
}

export type PostmortemRecord = {
  readonly draft: PostmortemDraft
  readonly result: PostmortemCheckResult
  readonly actionItems: readonly DebriefActionItem[]
}

export type DebriefRequestStatus = { readonly status: 'idle' } | { readonly status: 'submitting' }

export type PreventionCheck =
  | { readonly status: 'idle' }
  | { readonly status: 'loading'; readonly previous: PreventionStatus | null }
  | { readonly status: 'loaded'; readonly prevention: PreventionStatus }
  | {
      readonly status: 'error'
      readonly error: ApiError
      readonly previous: PreventionStatus | null
    }

export type DebriefState =
  | { readonly stage: 'outage' }
  | {
      readonly stage: 'debrief'
      readonly attemptId: AttemptId
      readonly draft: PostmortemDraft
      readonly submit: DebriefRequestStatus
      readonly result: PostmortemCheckResult | null
      readonly error: ApiError | null
    }
  | {
      readonly stage: 'rematch'
      readonly attemptId: AttemptId
      readonly postmortem: PostmortemRecord
      readonly preventionFollows: boolean
      readonly draft: RematchSubmission
      readonly submit: DebriefRequestStatus
      readonly error: ApiError | null
    }
  | {
      readonly stage: 'prevention'
      readonly attemptId: AttemptId
      readonly postmortem: PostmortemRecord
      readonly rematch: RematchRecord
      readonly check: PreventionCheck
    }
  | {
      readonly stage: 'closed'
      readonly attemptId: AttemptId
      readonly postmortem: PostmortemRecord
      readonly rematch: RematchRecord | null
    }

export type DebriefStage = DebriefState['stage']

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
  readonly hintsRevealed: number
  readonly stakeholdersEnabled: boolean
  readonly lastError: ExerciseError | null
  readonly alerts: ExerciseAlertsState
  readonly room: ExerciseRoomState
  readonly debrief: DebriefState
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

export type VideoManifestState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly entries: readonly VideoManifestEntry[] }
  | { readonly status: 'error'; readonly error: ApiError }

export type SignedPlaybackState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading'; readonly previous: SignedPlaybackResponse | null }
  | { readonly status: 'ready'; readonly playback: SignedPlaybackResponse }
  | {
      readonly status: 'error'
      readonly error: ApiError
      readonly previous: SignedPlaybackResponse | null
    }

export type LectureQuizPhase =
  | { readonly status: 'idle' }
  | { readonly status: 'submitting'; readonly lastResult: LectureQuizResult | null }
  | { readonly status: 'graded'; readonly result: LectureQuizResult }

export type LectureQuizState = {
  readonly answers: readonly LectureQuizChoice[]
  readonly phase: LectureQuizPhase
  readonly error: ApiError | null
}

export type LectureState = {
  readonly lectureId: LectureId
  readonly positionSeconds: number
  readonly playback: SignedPlaybackState
  readonly quiz: LectureQuizState
}

export type AppState = {
  readonly session: SessionState
  readonly grades: readonly Grade[]
  readonly gradeRecords: readonly GradeRecord[]
  readonly exercises: readonly ExerciseState[]
  readonly videoManifest: VideoManifestState
  readonly lectures: readonly LectureState[]
  readonly pagingWindow: PagingWindow
  readonly storage: StorageStatus
}

export type PersistedRoom = {
  readonly scriptedMessages: readonly Message[]
  readonly firedBeatIds: readonly string[]
  readonly symptomCleared: boolean
}

export type PersistedDebrief =
  | { readonly stage: 'outage' }
  | {
      readonly stage: 'debrief'
      readonly attemptId: AttemptId
      readonly draft: PostmortemDraft
      readonly result: PostmortemCheckResult | null
    }
  | {
      readonly stage: 'rematch'
      readonly attemptId: AttemptId
      readonly postmortem: PostmortemRecord
      readonly preventionFollows: boolean
      readonly draft: RematchSubmission
    }
  | {
      readonly stage: 'prevention'
      readonly attemptId: AttemptId
      readonly postmortem: PostmortemRecord
      readonly rematch: RematchRecord
      readonly prevention: PreventionStatus | null
    }
  | {
      readonly stage: 'closed'
      readonly attemptId: AttemptId
      readonly postmortem: PostmortemRecord
      readonly rematch: RematchRecord | null
    }

export type PersistedExercise = {
  readonly exerciseId: ExerciseId
  readonly attempt: Attempt | null
  readonly history: readonly Attempt[]
  readonly draftNote: string
  readonly clockPreference: ClockPreference
  readonly pause: PauseState
  readonly hintsRevealed?: number
  readonly stakeholdersEnabled?: boolean
  readonly room?: PersistedRoom
  readonly debrief?: PersistedDebrief
}

export type PersistedLecture = {
  readonly lectureId: LectureId
  readonly positionSeconds: number
  readonly lastQuizResult: LectureQuizResult | null
}

export type PersistedAppState = {
  readonly version: 3
  readonly learner: Learner | null
  readonly grades: readonly Grade[]
  readonly exercises: readonly PersistedExercise[]
  readonly lectures: readonly PersistedLecture[]
  readonly pagingWindow?: PagingWindow
  readonly gradeRecords?: readonly GradeRecord[]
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
  | {
      readonly type: 'attempt_restart_requested'
      readonly exerciseId: ExerciseId
      readonly variantChoice?: VariantChoice
    }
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
  | {
      readonly type: 'hint_revealed'
      readonly exerciseId: ExerciseId
      readonly totalHints: number
    }
  | {
      readonly type: 'stakeholders_toggled'
      readonly exerciseId: ExerciseId
      readonly enabled: boolean
      readonly at: number
    }
  | {
      readonly type: 'paging_window_changed'
      readonly pagingWindow: PagingWindow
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
  | {
      readonly type: 'room_message_post_requested'
      readonly exerciseId: ExerciseId
      readonly body: string
      readonly statusUpdate?: StatusPageUpdate
    }
  | {
      readonly type: 'room_message_posted'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly message: Message
    }
  | {
      readonly type: 'room_message_post_failed'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly error: ApiError
    }
  | { readonly type: 'room_error_dismissed'; readonly exerciseId: ExerciseId }
  | {
      readonly type: 'room_timeline_advanced'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly at: number
    }
  | {
      readonly type: 'room_symptom_changed'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly cleared: boolean
      readonly at: number
    }
  | {
      readonly type: 'postmortem_draft_changed'
      readonly exerciseId: ExerciseId
      readonly draft: PostmortemDraft
    }
  | { readonly type: 'postmortem_submit_requested'; readonly exerciseId: ExerciseId }
  | {
      readonly type: 'postmortem_checked'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly result: PostmortemCheckResult
    }
  | {
      readonly type: 'postmortem_review_confirmed'
      readonly exerciseId: ExerciseId
      readonly actNumber: number
    }
  | {
      readonly type: 'rematch_draft_changed'
      readonly exerciseId: ExerciseId
      readonly comparison: RematchSubmission
    }
  | { readonly type: 'rematch_submit_requested'; readonly exerciseId: ExerciseId }
  | {
      readonly type: 'rematch_recorded'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly record: RematchRecord
    }
  | {
      readonly type: 'debrief_request_failed'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly error: ApiError
    }
  | { readonly type: 'prevention_status_requested'; readonly exerciseId: ExerciseId }
  | {
      readonly type: 'prevention_status_loaded'
      readonly exerciseId: ExerciseId
      readonly prevention: PreventionStatus
    }
  | {
      readonly type: 'prevention_status_failed'
      readonly exerciseId: ExerciseId
      readonly error: ApiError
    }
  | {
      readonly type: 'action_item_toggled'
      readonly exerciseId: ExerciseId
      readonly index: number
      readonly done: boolean
    }
  | { readonly type: 'debrief_error_dismissed'; readonly exerciseId: ExerciseId }
  | { readonly type: 'video_manifest_requested' }
  | { readonly type: 'video_manifest_loaded'; readonly entries: readonly VideoManifestEntry[] }
  | { readonly type: 'video_manifest_failed'; readonly error: ApiError }
  | { readonly type: 'lecture_playback_requested'; readonly lectureId: LectureId }
  | {
      readonly type: 'lecture_playback_loaded'
      readonly lectureId: LectureId
      readonly playback: SignedPlaybackResponse
    }
  | {
      readonly type: 'lecture_playback_failed'
      readonly lectureId: LectureId
      readonly error: ApiError
    }
  | {
      readonly type: 'lecture_video_position_changed'
      readonly lectureId: LectureId
      readonly positionSeconds: number
    }
  | {
      readonly type: 'lecture_quiz_answer_selected'
      readonly lectureId: LectureId
      readonly questionId: string
      readonly optionId: string
    }
  | { readonly type: 'lecture_quiz_submit_requested'; readonly lectureId: LectureId }
  | {
      readonly type: 'lecture_quiz_submitted'
      readonly lectureId: LectureId
      readonly result: LectureQuizResult
    }
  | {
      readonly type: 'lecture_quiz_submit_failed'
      readonly lectureId: LectureId
      readonly error: ApiError
    }
  | { readonly type: 'lecture_quiz_reset'; readonly lectureId: LectureId }
  | { readonly type: 'lecture_quiz_error_dismissed'; readonly lectureId: LectureId }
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
      readonly type: 'api_post_room_message'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly request: PostRoomMessageRequest
    }
  | {
      readonly type: 'schedule_room_tick'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly delayMs: number
      readonly fireAt: number
    }
  | {
      readonly type: 'cancel_room_tick'
      readonly exerciseId: ExerciseId
    }
  | {
      readonly type: 'api_submit_postmortem'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly request: PostmortemSubmission
    }
  | {
      readonly type: 'api_submit_rematch'
      readonly exerciseId: ExerciseId
      readonly attemptId: AttemptId
      readonly request: RematchSubmission
    }
  | { readonly type: 'api_get_prevention_status'; readonly exerciseId: ExerciseId }
  | { readonly type: 'api_get_video_manifest' }
  | { readonly type: 'api_sign_playback'; readonly lectureId: LectureId }
  | {
      readonly type: 'api_submit_lecture_quiz'
      readonly lectureId: LectureId
      readonly request: SubmitLectureQuizRequest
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
