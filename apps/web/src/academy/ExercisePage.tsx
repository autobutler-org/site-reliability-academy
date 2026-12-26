import { useId, useMemo, useState } from 'react'
import { useParams } from 'react-router'

import { loadOutline } from '@sra/content/outline'
import { formatFileError, type ContentFileError } from '@sra/content/parse'
import {
  calculateErrorBudget,
  DEFAULT_PAGING_WINDOW,
  evaluatePagingWindow,
  notStarted,
  type PagingWindow,
  type VariantChoice,
} from '@sra/domain/attempt'
import type {
  AlertId,
  Attempt,
  Hint,
  RematchSubmission,
  Slo,
  StatusPageUpdate,
} from '@sra/domain/contract'
import type { Course, Pressure } from '@sra/domain/course'
import { assertNever } from '@sra/domain/exhaustive'
import { pipe } from '@sra/domain/fn'
import { parseExerciseId, type ExerciseId } from '@sra/domain/ids'
import { match, type Result } from '@sra/domain/result'
import type { RuntimeCapability } from '@sra/domain/runtime'

import { useApi, useSignInUrl } from '../api'
import {
  detectBrowserCapabilities,
  isClusterRunnerUnavailable,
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
  selectErrorBudget,
  selectHandoff,
  selectRemainingRestarts,
  useAppDispatch,
  useAppState,
  type ClockPreference,
  type ExerciseState,
  type Handoff,
  type PostmortemDraft,
} from '../state'
import {
  Badge,
  Button,
  Card,
  Dialog,
  Heading,
  Table,
  type BadgeTone,
  type TableColumn,
  type TableRow,
} from '../ui'
import { AlertsInbox } from './AlertsInbox'
import { DebriefPanel, HandoffCard } from './DebriefPanel'
import {
  attemptStatusBadge,
  findExerciseInCourse,
  formatBudgetPercent,
  formatElapsedMs,
  formatExerciseError,
  formatPagingHour,
  formatPagingWindowStatus,
  formatSloLabel,
  hintsForExercise,
  historyAttemptStatus,
  PAGING_END_HOURS,
  PAGING_START_HOURS,
  PAGING_TIME_ZONES,
  pagingWindowBadge,
  PRESSURE_META,
  restartDialogCopy,
  RUNS_IN_META,
  sloForExercise,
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
  readonly hints?: readonly Hint[]
  readonly slo?: Slo
  readonly pagingWindow?: PagingWindow
  readonly runtime?: LabRuntimeController
  readonly onStart: () => void
  readonly onRestart: (variantChoice?: VariantChoice) => void
  readonly onSubmit: () => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onDraftNoteChange: (note: string) => void
  readonly onClockPreferenceChange: (preference: ClockPreference) => void
  readonly onRevealHint?: (totalHints: number) => void
  readonly onToggleStakeholders?: (enabled: boolean) => void
  readonly onPagingWindowChange?: (pagingWindow: PagingWindow) => void
  readonly onDismissError: () => void
  readonly onRefreshAlerts?: () => void
  readonly onAcknowledgeAlert?: (alertId: AlertId) => void
  readonly onSilenceAlert?: (alertId: AlertId, durationMs: number, reason: string) => void
  readonly onDismissAlertsError?: () => void
  readonly onPostRoomMessage?: (body: string, statusUpdate?: StatusPageUpdate) => void
  readonly onDismissRoomError?: () => void
  readonly debrief?: DebriefHandlers
  readonly carriedOver?: CarriedOver
}

export type DebriefHandlers = {
  readonly onPostmortemChange: (draft: PostmortemDraft) => void
  readonly onSubmitPostmortem: () => void
  readonly onConfirmReview: () => void
  readonly onRematchChange: (comparison: RematchSubmission) => void
  readonly onSubmitRematch: () => void
  readonly onCheckPrevention: () => void
  readonly onToggleActionItem: (index: number, done: boolean) => void
  readonly onDismissError: () => void
}

export type CarriedOver = {
  readonly from: string
  readonly handoff: Handoff
  readonly onToggleActionItem: (index: number, done: boolean) => void
}

type PreviousOutage = {
  readonly exerciseId: ExerciseId
  readonly label: string
}

function previousModuleOutage(course: Course, entry: ExerciseEntry): PreviousOutage | null {
  const { module } = entry
  if (module === null) return null
  const firstExerciseId = module.lectures[0]?.exercise.id ?? module.outage.id
  if (entry.exercise.id !== firstExerciseId) return null
  const modules = course.acts.flatMap((act) => act.modules)
  const previous = modules[modules.findIndex((candidate) => candidate.id === module.id) - 1]
  return previous === undefined
    ? null
    : {
        exerciseId: previous.outage.id,
        label: `Module ${previous.number}: ${previous.title}`,
      }
}

export type ExercisePageProps = {
  readonly outline?: Result<Course, readonly ContentFileError[]>
  readonly now?: () => number
  readonly runtimeCapabilities?: readonly RuntimeCapability[]
  readonly runtimeProfileFor?: (entry: ExerciseEntry) => ExerciseRuntimeProfile
  readonly hintsFor?: (entry: ExerciseEntry) => readonly Hint[]
  readonly sloFor?: (entry: ExerciseEntry) => Slo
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

type AssistantMode = 'learn' | 'build' | 'outage' | 'debrief' | 'rematch' | 'prevent'

type AssistantModeMeta = {
  readonly stageLabel: string
  readonly policyBadge: string
  readonly tone: BadgeTone
  readonly guidance: string
}

const MODE_SYNC_NOTE = 'Run this in your starter repository to keep your local MODE file aligned.'

const ASSISTANT_MODE_META: Readonly<Record<AssistantMode, AssistantModeMeta>> = {
  learn: {
    stageLabel: 'Learn',
    policyBadge: 'AI allowed',
    tone: 'neutral',
    guidance:
      'Bring your own AI assistant while reading concepts, exploring ideas, and reviewing notes.',
  },
  build: {
    stageLabel: 'Build',
    policyBadge: 'AI allowed',
    tone: 'neutral',
    guidance:
      'Bring your own AI assistant while building and working through this practice exercise.',
  },
  outage: {
    stageLabel: 'Outage',
    policyBadge: 'AI off',
    tone: 'accent',
    guidance:
      'Turn AI assistants off during this outage or final and diagnose the failure yourself.',
  },
  debrief: {
    stageLabel: 'Debrief',
    policyBadge: 'AI off',
    tone: 'accent',
    guidance:
      'Keep AI assistants off while writing your blameless postmortem from your own notes and evidence.',
  },
  rematch: {
    stageLabel: 'Rematch',
    policyBadge: 'AI on for rematch',
    tone: 'success',
    guidance:
      'AI is back on for the rematch. Feed the evidence bundle to your own assistant and compare its diagnosis with yours.',
  },
  prevent: {
    stageLabel: 'Prevention',
    policyBadge: 'AI on for prevention',
    tone: 'success',
    guidance:
      'AI is on while you build and verify the guardrail commit that catches this outage early.',
  },
}

function practiceModeForAttempt(attempt: Attempt | null): AssistantMode {
  if (attempt === null) return 'learn'
  switch (attempt.state.status) {
    case 'not_started':
    case 'graded':
    case 'abandoned':
      return 'learn'
    case 'running':
    case 'submitted':
      return 'build'
    default:
      return assertNever(attempt.state)
  }
}

function practiceAssistantMode(phase: ExerciseState['phase']): AssistantMode {
  switch (phase.status) {
    case 'idle':
      return 'learn'
    case 'starting':
    case 'loading':
      return practiceModeForAttempt(phase.previous)
    case 'active':
      return practiceModeForAttempt(phase.attempt)
    case 'restarting':
    case 'submitting':
      return 'build'
    default:
      return assertNever(phase)
  }
}

function finalAssistantMode(exercise: ExerciseState): AssistantMode {
  if (isRunningAttempt(exercise)) return 'outage'
  switch (exercise.debrief.stage) {
    case 'outage':
      return 'outage'
    case 'debrief':
      return 'debrief'
    case 'rematch':
      return 'rematch'
    case 'prevention':
      return 'prevent'
    case 'closed':
      return 'learn'
    default:
      return assertNever(exercise.debrief)
  }
}

function deriveAssistantMode(pressure: Pressure, exercise: ExerciseState): AssistantMode {
  switch (pressure) {
    case 'practice':
      return practiceAssistantMode(exercise.phase)
    case 'module_final':
    case 'act_final':
      return finalAssistantMode(exercise)
    default:
      return assertNever(pressure)
  }
}

type CopyFeedback =
  | { readonly status: 'idle' }
  | { readonly status: 'copied'; readonly command: string }
  | { readonly status: 'unavailable'; readonly command: string }

function AssistantModeBanner({ mode }: { readonly mode: AssistantMode }) {
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback>({ status: 'idle' })
  const headingId = useId()
  const meta = ASSISTANT_MODE_META[mode]
  const command = `make mode/${mode}`
  const isCopied = copyFeedback.status === 'copied' && copyFeedback.command === command
  const isUnavailable = copyFeedback.status === 'unavailable' && copyFeedback.command === command

  const copyCommand = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(command)
        setCopyFeedback({ status: 'copied', command })
        return
      }
      setCopyFeedback({ status: 'unavailable', command })
    } catch {
      setCopyFeedback({ status: 'unavailable', command })
    }
  }

  return (
    <Card as="section" aria-labelledby={headingId}>
      <div className={styles.normBanner}>
        <div className={styles.sectionHeader}>
          <div className={styles.normHeader}>
            <Heading level={2} size="sm" id={headingId}>
              AI rules MODE: <span className={styles.mono}>{mode}</span>
            </Heading>
            <Badge tone={meta.tone}>{meta.policyBadge}</Badge>
          </div>
          <Badge tone="neutral">Stage: {meta.stageLabel}</Badge>
        </div>
        <p className={styles.notice}>
          {meta.guidance} {MODE_SYNC_NOTE}
        </p>
        <div className={styles.actions}>
          <code className={styles.mono}>{command}</code>
          <Button variant="secondary" size="small" onClick={() => void copyCommand()}>
            {isCopied ? 'Copied' : `Copy ${command}`}
          </Button>
        </div>
        {(isCopied || isUnavailable) && (
          <p className={styles.notice} aria-live="polite">
            {isCopied
              ? `Copied ${command} to your clipboard.`
              : `Clipboard unavailable — copy ${command} manually.`}
          </p>
        )}
      </div>
    </Card>
  )
}

export function ExerciseView({
  entry,
  exercise,
  now,
  hints: providedHints,
  slo: providedSlo,
  pagingWindow = DEFAULT_PAGING_WINDOW,
  runtime,
  onStart,
  onRestart,
  onSubmit,
  onPause,
  onResume,
  onDraftNoteChange,
  onClockPreferenceChange,
  onRevealHint,
  onToggleStakeholders,
  onPagingWindowChange,
  onDismissError,
  onRefreshAlerts,
  onAcknowledgeAlert,
  onSilenceAlert,
  onDismissAlertsError,
  onPostRoomMessage,
  onDismissRoomError,
  debrief,
  carriedOver,
}: ExerciseViewProps) {
  const [restartDialogOpen, setRestartDialogOpen] = useState(false)
  const [restartVariantChoice, setRestartVariantChoice] = useState<VariantChoice>('same')
  const [pagingError, setPagingError] = useState<string | null>(null)
  const notesId = useId()
  const notesHintId = useId()
  const untimedId = useId()
  const untimedHintId = useId()
  const stakeholdersId = useId()
  const stakeholdersHintId = useId()
  const runnerUnavailableId = useId()
  const aiNormId = useId()
  const hintsHeadingId = useId()
  const budgetMeterId = useId()
  const variantChoiceName = useId()
  const pagingHeadingId = useId()
  const pagingEnabledId = useId()
  const pagingZoneId = useId()
  const pagingStartId = useId()
  const pagingEndId = useId()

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
  const clusterRunnerUnavailable =
    runtime !== undefined &&
    runtime.state.phase === 'unsupported' &&
    isClusterRunnerUnavailable(runtime.state.selectionError)
  const submitBlockedReason = clusterRunnerUnavailable
    ? 'Cannot submit because this exercise needs the cluster lab runner on your own cluster, and the runner is not available yet.'
    : null
  const clusterRunnerNeedsReport =
    runtime !== undefined &&
    runtime.state.phase === 'ready' &&
    runtime.state.selected.runtime === 'cluster-runner' &&
    (runtime.state.symptoms.symptoms.length === 0 ||
      !runtime.state.symptoms.symptoms.every((symptom) => symptom.state === 'absent'))
  const isPractice = entry.exercise.pressure === 'practice'
  const isFinal = !isPractice
  const assistantMode = deriveAssistantMode(entry.exercise.pressure, exercise)
  const elapsedMs = selectEffectiveElapsedMs(exercise, now)
  const remaining = selectRemainingRestarts(exercise)
  const hints = isPractice ? (providedHints ?? hintsForExercise(entry)) : []
  const revealedHints = hints.slice(0, exercise.hintsRevealed)
  const slo = providedSlo ?? sloForExercise(entry)
  const sloLabel = formatSloLabel(slo)
  const errorBudget =
    selectErrorBudget(exercise, slo, now) ??
    calculateErrorBudget(
      notStarted(entry.exercise.id, { pressure: 'module_final' }, 'preview'),
      slo,
      now
    )
  const pagingEvaluationResult = evaluatePagingWindow(pagingWindow, now)
  const pagingEvaluation =
    pagingEvaluationResult.kind === 'ok'
      ? pagingEvaluationResult.value
      : ({ status: 'opted_out' } as const)
  const pagingBadge = pagingWindowBadge(pagingEvaluation)
  const timeZoneOptions = PAGING_TIME_ZONES.includes(pagingWindow.timeZone)
    ? PAGING_TIME_ZONES
    : [pagingWindow.timeZone, ...PAGING_TIME_ZONES]
  const effectiveVariantChoice: VariantChoice = isPractice ? restartVariantChoice : 'new'
  const dialogCopy =
    activeAttempt && canRestart
      ? restartDialogCopy(activeAttempt, exercise.clockPreference, effectiveVariantChoice)
      : null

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

  const openRestartDialog = () => {
    setRestartVariantChoice(isPractice ? 'same' : 'new')
    setRestartDialogOpen(true)
  }

  const confirmRestart = () => {
    setRestartDialogOpen(false)
    onRestart(effectiveVariantChoice)
  }

  const updatePagingWindow = (next: PagingWindow) => {
    if (next.startHour >= next.endHour) {
      setPagingError('Allowed until must be later than allowed from so nothing pages overnight.')
      return
    }
    setPagingError(null)
    onPagingWindowChange?.(next)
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

      {clusterRunnerUnavailable && (
        <Card as="section" aria-labelledby={runnerUnavailableId}>
          <div className={styles.normBanner}>
            <div className={styles.normHeader}>
              <Heading level={2} size="sm" id={runnerUnavailableId}>
                Lab runner not available yet
              </Heading>
              <Badge tone="accent">Cluster required</Badge>
            </div>
            <p className={styles.notice}>
              This exercise needs the lab runner on your own Kubernetes cluster, and the runner is
              not available yet. Lectures, briefs, and quizzes stay fully usable, and this exercise
              cannot be passed until the runner ships and verifies your cluster.
            </p>
          </div>
        </Card>
      )}

      {isFinal && (
        <Card as="section" aria-labelledby={aiNormId}>
          <div className={styles.normBanner}>
            <div className={styles.normHeader}>
              <Heading level={2} size="sm" id={aiNormId}>
                No AI during outages
              </Heading>
              <Badge tone="accent">Outage norm</Badge>
            </div>
            <p className={styles.notice}>
              Keep AI assistants turned off during this{' '}
              {entry.exercise.pressure === 'act_final' ? 'act final' : 'outage'}. Hints are disabled
              and scripted stakeholders are active so you can form and test your own hypotheses.
            </p>
          </div>
        </Card>
      )}

      <AssistantModeBanner mode={assistantMode} />

      {carriedOver && (
        <HandoffCard
          from={carriedOver.from}
          handoff={carriedOver.handoff}
          onToggleActionItem={carriedOver.onToggleActionItem}
        />
      )}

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
                  <>
                    <div className={styles.metaRow}>
                      <dt>Restarts</dt>
                      <dd>
                        {activeAttempt.state.restarts} of {activeAttempt.state.policy.restartLimit}{' '}
                        used
                      </dd>
                    </div>
                    {remaining !== null && (
                      <div className={styles.metaRow}>
                        <dt>Remaining restarts</dt>
                        <dd>
                          <Badge tone={remaining === 0 ? 'danger' : 'neutral'}>
                            {remaining} {remaining === 1 ? 'restart' : 'restarts'} remaining
                          </Badge>
                        </dd>
                      </div>
                    )}
                  </>
                ) : (
                  activeAttempt.state.restarts > 0 && (
                    <div className={styles.metaRow}>
                      <dt>Restarts</dt>
                      <dd>{activeAttempt.state.restarts}</dd>
                    </div>
                  )
                )}
                {isPractice && hints.length > 0 && (
                  <div className={styles.metaRow}>
                    <dt>Hints used</dt>
                    <dd>
                      {exercise.hintsRevealed} of {hints.length}
                    </dd>
                  </div>
                )}
              </>
            )}
          </dl>

          {isPaused && (
            <p className={styles.notice} role="status">
              Practice is paused. Resume when you are ready to continue.
            </p>
          )}

          {isPractice && onToggleStakeholders && (
            <div className={styles.practiceControl}>
              <label htmlFor={stakeholdersId} className={styles.checkboxLabel}>
                <input
                  id={stakeholdersId}
                  type="checkbox"
                  className={styles.checkbox}
                  checked={exercise.stakeholdersEnabled}
                  aria-describedby={stakeholdersHintId}
                  onChange={(event) => onToggleStakeholders(event.target.checked)}
                />
                Enable scripted stakeholders
              </label>
              <p id={stakeholdersHintId} className={styles.hint}>
                Off by default in practice. Turn on to practice incident-room check-ins and status
                nudges.
              </p>
            </div>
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
                  Your grade is identical with or without the clock.
                </p>
              </div>

              {exercise.clockPreference === 'timed' ? (
                <>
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

                  <div className={styles.budgetPanel}>
                    <div className={styles.budgetHeader}>
                      <label htmlFor={budgetMeterId} className={styles.clockLabel}>
                        Error budget spent
                      </label>
                      <Badge tone={errorBudget.exhausted ? 'danger' : 'neutral'}>{sloLabel}</Badge>
                    </div>
                    <meter
                      id={budgetMeterId}
                      className={styles.meter}
                      min={0}
                      max={100}
                      low={25}
                      high={75}
                      optimum={0}
                      value={Math.min(100, Number(errorBudget.budgetSpentPercent.toFixed(1)))}
                      aria-valuetext={`${formatBudgetPercent(errorBudget.budgetSpentPercent)} of ${sloLabel} error budget spent, ${formatElapsedMs(errorBudget.budgetRemainingMs)} remaining`}
                    />
                    <p className={styles.budgetReadout}>
                      <span className={styles.mono}>
                        {formatBudgetPercent(errorBudget.budgetSpentPercent)}
                      </span>{' '}
                      of {sloLabel} spent ·{' '}
                      <span className={styles.mono}>
                        {formatElapsedMs(errorBudget.budgetRemainingMs)}
                      </span>{' '}
                      remaining
                      {errorBudget.exhausted ? ' — error budget exhausted' : ''}
                    </p>
                  </div>
                </>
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
                  disabled={busy || submitBlockedReason !== null}
                >
                  {exercise.phase.status === 'submitting' ? 'Submitting…' : 'Submit attempt'}
                </Button>
                <Button variant="danger" onClick={openRestartDialog} disabled={busy || !canRestart}>
                  {exercise.phase.status === 'restarting' ? 'Restarting…' : 'Restart exercise'}
                </Button>
              </>
            )}
          </div>

          {running && submitBlockedReason !== null && (
            <p className={styles.notice} role="status">
              {submitBlockedReason}
            </p>
          )}

          {running && submitBlockedReason === null && clusterRunnerNeedsReport && (
            <p className={styles.notice}>
              Run lab verify on your cluster before submitting; attempts without a runner report
              showing all symptoms cleared will not pass.
            </p>
          )}

          {running && !canRestart && activeAttempt?.state.policy.pressure === 'act_final' && (
            <p className={styles.limitNote}>
              Restart limit reached ({activeAttempt.state.policy.restartLimit} of{' '}
              {activeAttempt.state.policy.restartLimit} restarts used).
            </p>
          )}
        </div>
      </Card>

      {isPractice && hints.length > 0 && onRevealHint && (
        <Card as="section" aria-labelledby={hintsHeadingId}>
          <div className={styles.sectionBody}>
            <div className={styles.sectionHeader}>
              <Heading level={2} id={hintsHeadingId}>
                Hint ladder
              </Heading>
              <Badge tone="neutral">
                {exercise.hintsRevealed} of {hints.length} hints used
              </Badge>
            </div>
            <p className={styles.notice}>
              Reveal one hint at a time from the scenario brief. Hints are available in practice
              only and never appear in module or act finals.
            </p>
            {revealedHints.length > 0 && (
              <ol className={styles.hintList} aria-label="Revealed hints">
                {revealedHints.map((hint, index) => (
                  <li key={hint.id} className={styles.hintItem}>
                    <span className={styles.hintStep}>Hint {index + 1}</span>
                    <p className={styles.hintText}>{hint.text}</p>
                  </li>
                ))}
              </ol>
            )}
            {!running ? (
              <p className={styles.notice}>Start the exercise to reveal hints one at a time.</p>
            ) : exercise.hintsRevealed < hints.length ? (
              <div className={styles.actions}>
                <Button
                  variant="secondary"
                  onClick={() => onRevealHint(hints.length)}
                  disabled={busy}
                >
                  Reveal hint {exercise.hintsRevealed + 1} of {hints.length}
                </Button>
              </div>
            ) : (
              <p className={styles.notice} aria-live="polite">
                All {hints.length} hints revealed.
              </p>
            )}
          </div>
        </Card>
      )}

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

      {isFinal && debrief && (
        <DebriefPanel
          exercise={exercise}
          actNumber={entry.act.number}
          incident={{
            title: entry.exercise.title,
            summary: entry.exercise.pressure === 'module_final' ? entry.exercise.summary : null,
          }}
          {...debrief}
        />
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

      {onPagingWindowChange && (
        <Card as="section" aria-labelledby={pagingHeadingId}>
          <div className={styles.sectionBody}>
            <div className={styles.sectionHeader}>
              <Heading level={2} id={pagingHeadingId}>
                Paging window preferences
              </Heading>
              <Badge tone={pagingBadge.tone}>{pagingBadge.label}</Badge>
            </div>
            <p className={styles.notice}>
              Opt in to a paging window so nothing pages overnight or outside your chosen hours.
            </p>
            <label htmlFor={pagingEnabledId} className={styles.checkboxLabel}>
              <input
                id={pagingEnabledId}
                type="checkbox"
                className={styles.checkbox}
                checked={pagingWindow.enabled}
                onChange={(event) =>
                  updatePagingWindow({ ...pagingWindow, enabled: event.target.checked })
                }
              />
              Enable opt-in paging window
            </label>
            <div className={styles.pagingControls}>
              <div className={styles.selectGroup}>
                <label htmlFor={pagingZoneId} className={styles.fieldLabel}>
                  Time zone
                </label>
                <select
                  id={pagingZoneId}
                  className={styles.select}
                  value={pagingWindow.timeZone}
                  onChange={(event) =>
                    updatePagingWindow({ ...pagingWindow, timeZone: event.target.value })
                  }
                >
                  {timeZoneOptions.map((zone) => (
                    <option key={zone} value={zone}>
                      {zone}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.selectGroup}>
                <label htmlFor={pagingStartId} className={styles.fieldLabel}>
                  Allowed from
                </label>
                <select
                  id={pagingStartId}
                  className={styles.select}
                  value={pagingWindow.startHour}
                  onChange={(event) =>
                    updatePagingWindow({
                      ...pagingWindow,
                      startHour: Number(event.target.value),
                    })
                  }
                >
                  {PAGING_START_HOURS.map((hour) => (
                    <option key={hour} value={hour}>
                      {formatPagingHour(hour)}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.selectGroup}>
                <label htmlFor={pagingEndId} className={styles.fieldLabel}>
                  Allowed until
                </label>
                <select
                  id={pagingEndId}
                  className={styles.select}
                  value={pagingWindow.endHour}
                  onChange={(event) =>
                    updatePagingWindow({
                      ...pagingWindow,
                      endHour: Number(event.target.value),
                    })
                  }
                >
                  {PAGING_END_HOURS.map((hour) => (
                    <option key={hour} value={hour}>
                      {formatPagingHour(hour)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {pagingError !== null && (
              <p className={styles.alertText} role="alert">
                {pagingError}
              </p>
            )}
            <p className={styles.notice} aria-live="polite">
              {formatPagingWindowStatus(pagingEvaluation, pagingWindow)}
            </p>
          </div>
        </Card>
      )}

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
            {isPractice && activeAttempt && (
              <fieldset className={styles.variantFieldset}>
                <legend className={styles.variantLegend}>Variant for the restarted attempt</legend>
                <label className={styles.radioLabel}>
                  <input
                    type="radio"
                    name={variantChoiceName}
                    value="same"
                    checked={restartVariantChoice === 'same'}
                    onChange={() => setRestartVariantChoice('same')}
                  />
                  Same variant (keep{' '}
                  <span className={styles.mono}>{activeAttempt.state.variant}</span>)
                </label>
                <label className={styles.radioLabel}>
                  <input
                    type="radio"
                    name={variantChoiceName}
                    value="new"
                    checked={restartVariantChoice === 'new'}
                    onChange={() => setRestartVariantChoice('new')}
                  />
                  New variant (assign a different variant)
                </label>
              </fieldset>
            )}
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
  previousOutage,
  now,
  runtimeCapabilities,
  runtimeProfileFor,
  hintsFor,
  sloFor,
  externalK8sProvider,
}: {
  readonly entry: ExerciseEntry
  readonly previousOutage: PreviousOutage | null
  readonly now?: () => number
  readonly runtimeCapabilities?: readonly RuntimeCapability[]
  readonly runtimeProfileFor?: (entry: ExerciseEntry) => ExerciseRuntimeProfile
  readonly hintsFor?: (entry: ExerciseEntry) => readonly Hint[]
  readonly sloFor?: (entry: ExerciseEntry) => Slo
  readonly externalK8sProvider?: ExternalBrowserK8sProvider
}) {
  const api = useApi()
  const signInUrl = useSignInUrl()
  const state = useAppState()
  const dispatch = useAppDispatch()
  const exerciseId = entry.exercise.id
  const exercise = getExerciseState(state, exerciseId)
  const activeAttempt = selectActiveAttempt(state, exerciseId)
  const handoff = previousOutage === null ? null : selectHandoff(state, previousOutage.exerciseId)

  const profile = useMemo(
    () => (runtimeProfileFor ? runtimeProfileFor(entry) : resolveExerciseRuntimeProfile(entry)),
    [entry, runtimeProfileFor]
  )
  const availableCapabilities = useMemo(
    () =>
      runtimeCapabilities ??
      detectBrowserCapabilities({
        externalK8sProvider,
        includeClusterRunner: signInUrl !== undefined,
      }),
    [runtimeCapabilities, externalK8sProvider, signInUrl]
  )
  const readTimestamp = now ?? defaultNow
  const runtime = useLabRuntime({
    exerciseId,
    profile,
    activeAttempt,
    api,
    availableCapabilities,
    externalK8sProvider,
    now: readTimestamp,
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
  const resolvedHints = useMemo(
    () => (hintsFor ? hintsFor(entry) : hintsForExercise(entry)),
    [entry, hintsFor]
  )
  const resolvedSlo = useMemo(
    () => (sloFor ? sloFor(entry) : sloForExercise(entry)),
    [entry, sloFor]
  )

  return (
    <ExerciseView
      entry={entry}
      exercise={exercise}
      now={now ? now() : clockNow}
      hints={resolvedHints}
      slo={resolvedSlo}
      pagingWindow={state.pagingWindow}
      runtime={runtime}
      onStart={() => dispatch({ type: 'attempt_start_requested', exerciseId })}
      onRestart={(variantChoice) =>
        dispatch({
          type: 'attempt_restart_requested',
          exerciseId,
          ...(variantChoice === undefined ? {} : { variantChoice }),
        })
      }
      onSubmit={() => dispatch({ type: 'attempt_submit_requested', exerciseId })}
      onPause={() => dispatch({ type: 'attempt_paused', exerciseId, at: readTimestamp() })}
      onResume={() => dispatch({ type: 'attempt_resumed', exerciseId, at: readTimestamp() })}
      onDraftNoteChange={(note) => dispatch({ type: 'draft_note_changed', exerciseId, note })}
      onClockPreferenceChange={(preference) =>
        dispatch({ type: 'clock_preference_changed', exerciseId, preference })
      }
      onRevealHint={(totalHints) => dispatch({ type: 'hint_revealed', exerciseId, totalHints })}
      onToggleStakeholders={(enabled) =>
        dispatch({ type: 'stakeholders_toggled', exerciseId, enabled, at: readTimestamp() })
      }
      onPagingWindowChange={(pagingWindow) =>
        dispatch({ type: 'paging_window_changed', pagingWindow })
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
      debrief={{
        onPostmortemChange: (draft) =>
          dispatch({ type: 'postmortem_draft_changed', exerciseId, draft }),
        onSubmitPostmortem: () => dispatch({ type: 'postmortem_submit_requested', exerciseId }),
        onConfirmReview: () =>
          dispatch({
            type: 'postmortem_review_confirmed',
            exerciseId,
            actNumber: entry.act.number,
          }),
        onRematchChange: (comparison) =>
          dispatch({ type: 'rematch_draft_changed', exerciseId, comparison }),
        onSubmitRematch: () => dispatch({ type: 'rematch_submit_requested', exerciseId }),
        onCheckPrevention: () => dispatch({ type: 'prevention_status_requested', exerciseId }),
        onToggleActionItem: (index, done) =>
          dispatch({ type: 'action_item_toggled', exerciseId, index, done }),
        onDismissError: () => dispatch({ type: 'debrief_error_dismissed', exerciseId }),
      }}
      carriedOver={
        previousOutage === null || handoff === null
          ? undefined
          : {
              from: previousOutage.label,
              handoff,
              onToggleActionItem: (index, done) =>
                dispatch({
                  type: 'action_item_toggled',
                  exerciseId: previousOutage.exerciseId,
                  index,
                  done,
                }),
            }
      }
    />
  )
}

export function ExercisePage({
  outline = DEFAULT_OUTLINE,
  now,
  runtimeCapabilities,
  runtimeProfileFor,
  hintsFor,
  sloFor,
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
            previousOutage={previousModuleOutage(course, entry)}
            now={now}
            runtimeCapabilities={runtimeCapabilities}
            runtimeProfileFor={runtimeProfileFor}
            hintsFor={hintsFor}
            sloFor={sloFor}
            externalK8sProvider={externalK8sProvider}
          />
        )
      },
    })
  )
}
