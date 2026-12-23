import { useId, useMemo, useState } from 'react'
import { useParams } from 'react-router'

import { loadOutline } from '@sra/content/outline'
import { formatFileError, type ContentFileError } from '@sra/content/parse'
import type { AlertId, StatusPageUpdate } from '@sra/domain/contract'
import type { Course } from '@sra/domain/course'
import { parseExerciseId } from '@sra/domain/ids'
import { pipe } from '@sra/domain/fn'
import { match, type Result } from '@sra/domain/result'
import type { RuntimeCapability } from '@sra/domain/runtime'

import { useApi } from '../api'
import {
  detectBrowserCapabilities,
  LabWorkspace,
  resolveExerciseRuntimeProfile,
  useLabRuntime,
  type ExerciseRuntimeProfile,
  type ExternalBrowserK8sProvider,
  type LabRuntimeController,
} from '../runtime'

import {
  canPauseExercise,
  canRestartExercise,
  getExerciseState,
  selectActiveAttempt,
  selectAttemptAlerts,
  selectEffectiveElapsedMs,
  useAppDispatch,
  useAppState,
  type ClockPreference,
  type ExerciseState,
} from '../state'
import { Badge, Button, Card, Dialog, Heading, Table, type TableColumn, type TableRow } from '../ui'
import { AlertsInbox } from './AlertsInbox'
import {
  attemptStatusBadge,
  findExerciseInCourse,
  formatElapsedMs,
  formatExerciseError,
  historyAttemptStatus,
  PRESSURE_META,
  restartDialogCopy,
  RUNS_IN_META,
  type ExerciseEntry,
} from './exerciseModel'
import styles from './ExercisePage.module.css'
import { IncidentRoom } from './IncidentRoom'
import { RouteLink } from './RouteLink'
import { defaultNow, useClock } from './useClock'
import { useRoomSymptomSync } from './useRoomSymptomSync'

const DEFAULT_OUTLINE: Result<Course, readonly ContentFileError[]> = loadOutline()

const HISTORY_COLUMNS: readonly TableColumn[] = [
  { id: 'attempt', header: 'Attempt' },
  { id: 'variant', header: 'Variant' },
  { id: 'status', header: 'Status' },
]

export type ExerciseViewProps = {
  readonly entry: ExerciseEntry
  readonly exercise: ExerciseState
  readonly now: number
  readonly runtime?: LabRuntimeController
  readonly onStart: () => void
  readonly onRestart: () => void
  readonly onSubmit: () => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onDraftNoteChange: (note: string) => void
  readonly onClockPreferenceChange: (preference: ClockPreference) => void
  readonly onDismissError: () => void
  readonly onRefreshAlerts?: () => void
  readonly onAcknowledgeAlert?: (alertId: AlertId) => void
  readonly onSilenceAlert?: (alertId: AlertId, durationMs: number, reason: string) => void
  readonly onDismissAlertsError?: () => void
  readonly onPostRoomMessage?: (body: string, statusUpdate?: StatusPageUpdate) => void
  readonly onDismissRoomError?: () => void
}

export type ExercisePageProps = {
  readonly outline?: Result<Course, readonly ContentFileError[]>
  readonly now?: () => number
  readonly runtimeCapabilities?: readonly RuntimeCapability[]
  readonly runtimeProfileFor?: (entry: ExerciseEntry) => ExerciseRuntimeProfile
  readonly externalK8sProvider?: ExternalBrowserK8sProvider
}

function canStartExercise(exercise: ExerciseState): boolean {
  return (
    exercise.phase.status === 'idle' ||
    (exercise.phase.status === 'active' &&
      (exercise.phase.attempt.state.status === 'graded' ||
        exercise.phase.attempt.state.status === 'abandoned'))
  )
}

function isRequestInFlight(exercise: ExerciseState): boolean {
  return (
    exercise.phase.status === 'starting' ||
    exercise.phase.status === 'restarting' ||
    exercise.phase.status === 'submitting' ||
    exercise.phase.status === 'loading'
  )
}

function isRunningAttempt(exercise: ExerciseState): boolean {
  return (
    (exercise.phase.status === 'active' ||
      exercise.phase.status === 'restarting' ||
      exercise.phase.status === 'submitting') &&
    exercise.phase.attempt.state.status === 'running'
  )
}

export function ExerciseView({
  entry,
  exercise,
  now,
  runtime,
  onStart,
  onRestart,
  onSubmit,
  onPause,
  onResume,
  onDraftNoteChange,
  onClockPreferenceChange,
  onDismissError,
  onRefreshAlerts,
  onAcknowledgeAlert,
  onSilenceAlert,
  onDismissAlertsError,
  onPostRoomMessage,
  onDismissRoomError,
}: ExerciseViewProps) {
  const [restartDialogOpen, setRestartDialogOpen] = useState(false)
  const notesId = useId()
  const notesHintId = useId()
  const untimedId = useId()
  const untimedHintId = useId()

  const runsIn = RUNS_IN_META[entry.runsIn]
  const pressure = PRESSURE_META[entry.exercise.pressure]
  const statusBadge = attemptStatusBadge(exercise)
  const activeAttempt =
    exercise.phase.status === 'idle'
      ? null
      : exercise.phase.status === 'starting' || exercise.phase.status === 'loading'
        ? exercise.phase.previous
        : exercise.phase.attempt
  const busy = isRequestInFlight(exercise)
  const canStart = canStartExercise(exercise)
  const running = isRunningAttempt(exercise)
  const canPause = canPauseExercise(exercise)
  const canRestart = canRestartExercise(exercise)
  const isPaused = exercise.phase.status === 'active' && exercise.phase.pause.status === 'paused'
  const isFinal = entry.exercise.pressure !== 'practice'
  const elapsedMs = selectEffectiveElapsedMs(exercise, now)
  const dialogCopy =
    activeAttempt && canRestart ? restartDialogCopy(activeAttempt, exercise.clockPreference) : null

  const historyRows: readonly TableRow[] = exercise.history.map((item) => {
    const badge = historyAttemptStatus(item)
    return {
      id: item.id,
      cells: {
        attempt: <span className={styles.mono}>{item.id}</span>,
        variant: <span className={styles.mono}>{item.state.variant}</span>,
        status: <Badge tone={badge.tone}>{badge.label}</Badge>,
      },
    }
  })

  const confirmRestart = () => {
    setRestartDialogOpen(false)
    onRestart()
  }

  return (
    <article className={styles.page}>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <RouteLink to="/acts">Course map</RouteLink>
        <span aria-hidden="true" className={styles.breadcrumbSeparator}>
          /
        </span>
        <span>
          Act {entry.act.number}: {entry.act.title}
        </span>
        {entry.module && (
          <>
            <span aria-hidden="true" className={styles.breadcrumbSeparator}>
              /
            </span>
            <span>
              Module {entry.module.number}: {entry.module.title}
            </span>
          </>
        )}
      </nav>

      <header className={styles.header}>
        <Heading level={1}>{entry.exercise.title}</Heading>
        {entry.exercise.pressure === 'module_final' && (
          <p className={styles.lede}>{entry.exercise.summary}</p>
        )}
        <div className={styles.badges}>
          <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
          <Badge tone={pressure.tone}>{pressure.label}</Badge>
          <Badge>{runsIn.label}</Badge>
        </div>
        <dl className={styles.metaList}>
          <div className={styles.metaRow}>
            <dt>Runs in</dt>
            <dd>
              {runsIn.label} — {runsIn.detail}
            </dd>
          </div>
          <div className={styles.metaRow}>
            <dt>Pressure</dt>
            <dd>
              {pressure.label} — {pressure.detail}
            </dd>
          </div>
        </dl>
      </header>

      {exercise.lastError && (
        <Card role="alert">
          <div className={styles.alertBody}>
            <p className={styles.alertText}>{formatExerciseError(exercise.lastError)}</p>
            <Button variant="secondary" size="small" onClick={onDismissError}>
              Dismiss
            </Button>
          </div>
        </Card>
      )}

      <Card as="section" aria-labelledby="attempt-section-title">
        <div className={styles.sectionBody}>
          <Heading level={2} id="attempt-section-title">
            Attempt
          </Heading>

          <dl className={styles.metaList}>
            <div className={styles.metaRow}>
              <dt>Status</dt>
              <dd>
                <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
              </dd>
            </div>
            {activeAttempt && (
              <>
                <div className={styles.metaRow}>
                  <dt>Attempt ID</dt>
                  <dd className={styles.mono}>{activeAttempt.id}</dd>
                </div>
                <div className={styles.metaRow}>
                  <dt>Variant</dt>
                  <dd className={styles.mono}>{activeAttempt.state.variant}</dd>
                </div>
                {activeAttempt.state.policy.pressure === 'act_final' ? (
                  <div className={styles.metaRow}>
                    <dt>Restarts</dt>
                    <dd>
                      {activeAttempt.state.restarts} of {activeAttempt.state.policy.restartLimit}{' '}
                      used
                    </dd>
                  </div>
                ) : (
                  activeAttempt.state.restarts > 0 && (
                    <div className={styles.metaRow}>
                      <dt>Restarts</dt>
                      <dd>{activeAttempt.state.restarts}</dd>
                    </div>
                  )
                )}
              </>
            )}
          </dl>

          {isPaused && (
            <p className={styles.notice} role="status">
              Practice is paused. Resume when you are ready to continue.
            </p>
          )}

          {isFinal && (
            <div className={styles.clockPanel}>
              <div className={styles.untimedControl}>
                <label htmlFor={untimedId} className={styles.checkboxLabel}>
                  <input
                    id={untimedId}
                    type="checkbox"
                    className={styles.checkbox}
                    checked={exercise.clockPreference === 'untimed'}
                    aria-describedby={untimedHintId}
                    onChange={(event) =>
                      onClockPreferenceChange(event.target.checked ? 'untimed' : 'timed')
                    }
                  />
                  Take this final without a clock
                </label>
                <p id={untimedHintId} className={styles.hint}>
                  Request an untimed final for the same grade.
                </p>
              </div>

              {exercise.clockPreference === 'timed' ? (
                <div className={styles.clockReadout}>
                  {activeAttempt &&
                  (activeAttempt.state.status === 'submitted' ||
                    activeAttempt.state.status === 'graded') ? (
                    <>
                      <span className={styles.clockLabel}>Recorded time</span>
                      <time className={styles.clockValue}>
                        {formatElapsedMs(
                          activeAttempt.state.submittedAt - activeAttempt.state.startedAt
                        )}
                      </time>
                    </>
                  ) : (
                    <>
                      <span className={styles.clockLabel}>Elapsed time</span>
                      <time role="timer" aria-label="Elapsed time" className={styles.clockValue}>
                        {formatElapsedMs(elapsedMs ?? 0)}
                      </time>
                      {elapsedMs === null && !running && (
                        <span className={styles.clockHint}>Starts when you begin.</span>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <p className={styles.notice}>
                  Untimed mode is on. No clock is shown, for the same grade.
                </p>
              )}
            </div>
          )}

          <div className={styles.actions}>
            {canStart && (
              <Button onClick={onStart}>
                {activeAttempt ? 'Start new attempt' : 'Start exercise'}
              </Button>
            )}

            {!canStart && !running && busy && (
              <Button disabled>
                {exercise.phase.status === 'starting' ? 'Starting…' : 'Loading…'}
              </Button>
            )}

            {running && (
              <>
                {canPause &&
                  (isPaused ? (
                    <Button variant="primary" onClick={onResume} disabled={busy}>
                      Resume
                    </Button>
                  ) : (
                    <Button variant="secondary" onClick={onPause} disabled={busy}>
                      Pause
                    </Button>
                  ))}
                <Button
                  variant={isPaused ? 'secondary' : 'primary'}
                  onClick={onSubmit}
                  disabled={busy}
                >
                  {exercise.phase.status === 'submitting' ? 'Submitting…' : 'Submit attempt'}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => setRestartDialogOpen(true)}
                  disabled={busy || !canRestart}
                >
                  {exercise.phase.status === 'restarting' ? 'Restarting…' : 'Restart exercise'}
                </Button>
              </>
            )}
          </div>

          {running && !canRestart && activeAttempt?.state.policy.pressure === 'act_final' && (
            <p className={styles.limitNote}>
              Restart limit reached ({activeAttempt.state.policy.restartLimit} of{' '}
              {activeAttempt.state.policy.restartLimit} restarts used).
            </p>
          )}
        </div>
      </Card>

      {activeAttempt &&
        activeAttempt.state.status !== 'not_started' &&
        onAcknowledgeAlert &&
        onSilenceAlert && (
          <AlertsInbox
            key={`alerts-${activeAttempt.id}`}
            exercise={exercise}
            now={now}
            onRefresh={onRefreshAlerts}
            onAcknowledge={onAcknowledgeAlert}
            onSilence={onSilenceAlert}
            onDismissError={onDismissAlertsError}
          />
        )}

      {activeAttempt && activeAttempt.state.status !== 'not_started' && onPostRoomMessage && (
        <IncidentRoom
          key={`room-${activeAttempt.id}`}
          exercise={exercise}
          pressure={entry.exercise.pressure}
          onPostMessage={onPostRoomMessage}
          onDismissError={onDismissRoomError}
        />
      )}

      {runtime && (
        <div className={styles.workspaceSlot}>
          <LabWorkspace controller={runtime} paused={isPaused} />
        </div>
      )}

      {activeAttempt &&
        (activeAttempt.state.status === 'submitted' || activeAttempt.state.status === 'graded') && (
          <Card as="section" role="status" aria-labelledby="outcome-section-title">
            <div className={styles.sectionBody}>
              <div className={styles.outcomeHeader}>
                <Heading level={2} id="outcome-section-title">
                  {activeAttempt.state.status === 'submitted'
                    ? 'Attempt submitted'
                    : activeAttempt.state.outcome === 'passed'
                      ? 'Attempt passed'
                      : 'Attempt failed'}
                </Heading>
                <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
              </div>
              {activeAttempt.state.status === 'submitted' ? (
                <p className={styles.notice}>
                  Your submission has been recorded and is waiting for grading.
                </p>
              ) : activeAttempt.state.outcome === 'passed' ? (
                <p className={styles.notice}>
                  Completed on variant{' '}
                  <span className={styles.mono}>{activeAttempt.state.variant}</span>.
                </p>
              ) : (
                <p className={styles.notice}>
                  {activeAttempt.state.policy.pressure === 'module_final'
                    ? 'You can start a new attempt; it will use a new variant.'
                    : 'You can start a new attempt whenever you are ready.'}
                </p>
              )}
              {activeAttempt.state.messages.length > 0 && (
                <div>
                  <Heading level={3} size="sm">
                    Submitted notes
                  </Heading>
                  <p className={styles.submittedNote}>
                    {activeAttempt.state.messages[activeAttempt.state.messages.length - 1]?.body}
                  </p>
                </div>
              )}
            </div>
          </Card>
        )}

      <Card as="section" aria-labelledby="notes-section-title">
        <div className={styles.sectionBody}>
          <Heading level={2} id="notes-section-title">
            Your work
          </Heading>
          <div className={styles.fieldGroup}>
            <label htmlFor={notesId} className={styles.fieldLabel}>
              Investigation notes
            </label>
            <p id={notesHintId} className={styles.hint}>
              Your notes stay with you across restarts and are included when you submit.
            </p>
            <textarea
              id={notesId}
              className={styles.textarea}
              aria-describedby={notesHintId}
              value={exercise.draftNote}
              onChange={(event) => onDraftNoteChange(event.target.value)}
            />
          </div>
        </div>
      </Card>

      {historyRows.length > 0 && (
        <Card as="section" aria-labelledby="history-section-title">
          <div className={styles.sectionBody}>
            <Heading level={2} id="history-section-title">
              Attempt history
            </Heading>
            <Table
              caption="Previous attempts for this exercise"
              columns={HISTORY_COLUMNS}
              rows={historyRows}
              rowHeader="attempt"
            />
          </div>
        </Card>
      )}

      <Dialog
        open={restartDialogOpen && dialogCopy !== null}
        onClose={() => setRestartDialogOpen(false)}
        title="Restart this exercise?"
      >
        {dialogCopy && (
          <div className={styles.dialogBody}>
            <div className={styles.dialogSection}>
              <Heading level={3} size="sm">
                What will be reset
              </Heading>
              <ul className={styles.dialogList}>
                {dialogCopy.willReset.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className={styles.dialogSection}>
              <Heading level={3} size="sm">
                What will not be reset
              </Heading>
              <ul className={styles.dialogList}>
                {dialogCopy.willKeep.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className={styles.dialogActions}>
              <Button variant="secondary" onClick={() => setRestartDialogOpen(false)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={confirmRestart}>
                Confirm restart
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </article>
  )
}

function ExerciseNotFound() {
  return (
    <article className={styles.page}>
      <Heading level={1}>Exercise not found</Heading>
      <Card role="note">
        <p className={styles.notice}>
          That exercise does not exist in the course outline. Return to the{' '}
          <RouteLink to="/acts">course map</RouteLink> to choose an exercise.
        </p>
      </Card>
    </article>
  )
}

function ConnectedExercise({
  entry,
  now,
  runtimeCapabilities,
  runtimeProfileFor,
  externalK8sProvider,
}: {
  readonly entry: ExerciseEntry
  readonly now?: () => number
  readonly runtimeCapabilities?: readonly RuntimeCapability[]
  readonly runtimeProfileFor?: (entry: ExerciseEntry) => ExerciseRuntimeProfile
  readonly externalK8sProvider?: ExternalBrowserK8sProvider
}) {
  const api = useApi()
  const state = useAppState()
  const dispatch = useAppDispatch()
  const exerciseId = entry.exercise.id
  const exercise = getExerciseState(state, exerciseId)
  const activeAttempt = selectActiveAttempt(state, exerciseId)

  const profile = useMemo(
    () => (runtimeProfileFor ? runtimeProfileFor(entry) : resolveExerciseRuntimeProfile(entry)),
    [entry, runtimeProfileFor]
  )
  const availableCapabilities = useMemo(
    () => runtimeCapabilities ?? detectBrowserCapabilities({ externalK8sProvider }),
    [runtimeCapabilities, externalK8sProvider]
  )
  const runtime = useLabRuntime({
    exerciseId,
    profile,
    activeAttempt,
    api,
    availableCapabilities,
    externalK8sProvider,
    now,
  })

  useRoomSymptomSync(exerciseId, exercise, runtime.state, dispatch)

  const isPaused = exercise.phase.status === 'active' && exercise.phase.pause.status === 'paused'
  const alerts = selectAttemptAlerts(exercise)
  const hasLiveAlerts =
    exercise.phase.status === 'active' &&
    activeAttempt?.state.status === 'running' &&
    alerts.some((alert) => alert.status === 'firing' || alert.status === 'silenced')

  const timerActive =
    !isPaused &&
    (hasLiveAlerts ||
      (entry.exercise.pressure !== 'practice' &&
        exercise.clockPreference === 'timed' &&
        exercise.phase.status === 'active' &&
        activeAttempt?.state.status === 'running'))

  const clockNow = useClock(timerActive, now)
  const readTimestamp = now ?? defaultNow

  return (
    <ExerciseView
      entry={entry}
      exercise={exercise}
      now={now ? now() : clockNow}
      runtime={runtime}
      onStart={() => dispatch({ type: 'attempt_start_requested', exerciseId })}
      onRestart={() => dispatch({ type: 'attempt_restart_requested', exerciseId })}
      onSubmit={() => dispatch({ type: 'attempt_submit_requested', exerciseId })}
      onPause={() => dispatch({ type: 'attempt_paused', exerciseId, at: readTimestamp() })}
      onResume={() => dispatch({ type: 'attempt_resumed', exerciseId, at: readTimestamp() })}
      onDraftNoteChange={(note) => dispatch({ type: 'draft_note_changed', exerciseId, note })}
      onClockPreferenceChange={(preference) =>
        dispatch({ type: 'clock_preference_changed', exerciseId, preference })
      }
      onDismissError={() => dispatch({ type: 'exercise_error_dismissed', exerciseId })}
      onRefreshAlerts={() => dispatch({ type: 'alerts_load_requested', exerciseId })}
      onAcknowledgeAlert={(alertId) =>
        dispatch({ type: 'alert_ack_requested', exerciseId, alertId })
      }
      onSilenceAlert={(alertId, durationMs, reason) =>
        dispatch({ type: 'alert_silence_requested', exerciseId, alertId, durationMs, reason })
      }
      onDismissAlertsError={() => dispatch({ type: 'alerts_error_dismissed', exerciseId })}
      onPostRoomMessage={(body, statusUpdate) =>
        dispatch({
          type: 'room_message_post_requested',
          exerciseId,
          body,
          ...(statusUpdate === undefined ? {} : { statusUpdate }),
        })
      }
      onDismissRoomError={() => dispatch({ type: 'room_error_dismissed', exerciseId })}
    />
  )
}

export function ExercisePage({
  outline = DEFAULT_OUTLINE,
  now,
  runtimeCapabilities,
  runtimeProfileFor,
  externalK8sProvider,
}: ExercisePageProps = {}) {
  const { exerciseId: rawId } = useParams<{ exerciseId: string }>()

  return pipe(
    outline,
    match({
      err: (errors) => (
        <article className={styles.page}>
          <Heading level={1}>Exercise</Heading>
          <Card role="alert">
            <Heading level={2} size="md">
              Could not load the course outline
            </Heading>
            <ul className={styles.errorList}>
              {errors.map((issue, index) => (
                <li key={`${issue.file}:${issue.field}:${index}`}>{formatFileError(issue)}</li>
              ))}
            </ul>
          </Card>
        </article>
      ),
      ok: (course) => {
        if (!rawId) return <ExerciseNotFound />
        const parsed = parseExerciseId(rawId)
        if (parsed.kind === 'err') return <ExerciseNotFound />
        const entry = findExerciseInCourse(course, parsed.value)
        if (!entry) return <ExerciseNotFound />
        return (
          <ConnectedExercise
            entry={entry}
            now={now}
            runtimeCapabilities={runtimeCapabilities}
            runtimeProfileFor={runtimeProfileFor}
            externalK8sProvider={externalK8sProvider}
          />
        )
      },
    })
  )
}
