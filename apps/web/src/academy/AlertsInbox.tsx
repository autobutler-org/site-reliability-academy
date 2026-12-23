import { useId, useState, type FormEvent } from 'react'

import type { Alert, AlertId, AlertSeverity, AlertSource, AlertStatus } from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'

import {
  canAcknowledgeAlert,
  canSilenceAlert,
  selectAlertCounts,
  selectAlertFiringDurationMs,
  selectAttemptAlerts,
  selectFilteredAlerts,
  selectPendingAlertAction,
  selectSilenceRemainingMs,
  type AlertFilter,
  type ExerciseState,
} from '../state'
import {
  Badge,
  Button,
  Card,
  Dialog,
  Field,
  Heading,
  Table,
  Tabs,
  type BadgeTone,
  type TabItem,
  type TableColumn,
  type TableRow,
} from '../ui'
import styles from './AlertsInbox.module.css'

export type AlertsInboxProps = {
  readonly exercise: ExerciseState
  readonly now: number
  readonly onRefresh?: () => void
  readonly onAcknowledge: (alertId: AlertId) => void
  readonly onSilence: (alertId: AlertId, durationMs: number, reason: string) => void
  readonly onDismissError?: () => void
}

type BadgeMeta = {
  readonly label: string
  readonly tone: BadgeTone
}

type SilenceDurationOption = {
  readonly label: string
  readonly durationMs: number
}

const FILTER_ORDER: readonly AlertFilter[] = [
  'firing',
  'acknowledged',
  'silenced',
  'resolved',
  'all',
]

const FILTER_LABELS: Readonly<Record<AlertFilter, string>> = {
  firing: 'Firing',
  acknowledged: 'Acknowledged',
  silenced: 'Silenced',
  resolved: 'Resolved',
  all: 'All',
}

const EMPTY_MESSAGES: Readonly<Record<AlertFilter, string>> = {
  firing: 'No firing alerts.',
  acknowledged: 'No acknowledged alerts.',
  silenced: 'No silenced alerts.',
  resolved: 'No resolved alerts.',
  all: 'No alerts for this attempt yet.',
}

const SEVERITY_META: Readonly<Record<AlertSeverity, BadgeMeta>> = {
  critical: { label: 'Critical', tone: 'danger' },
  warning: { label: 'Warning', tone: 'accent' },
  info: { label: 'Info', tone: 'neutral' },
}

const STATUS_META: Readonly<Record<AlertStatus, BadgeMeta>> = {
  firing: { label: 'Firing', tone: 'danger' },
  acknowledged: { label: 'Acknowledged', tone: 'accent' },
  silenced: { label: 'Silenced', tone: 'neutral' },
  resolved: { label: 'Resolved', tone: 'success' },
}

const SOURCE_META: Readonly<Record<AlertSource, BadgeMeta>> = {
  scripted: { label: 'Scripted', tone: 'neutral' },
  alertmanager: { label: 'Cluster', tone: 'accent' },
}

const ALERT_COLUMNS: readonly TableColumn[] = [
  { id: 'alert', header: 'Alert' },
  { id: 'severity', header: 'Severity' },
  { id: 'status', header: 'Status' },
  { id: 'source', header: 'Source' },
  { id: 'duration', header: 'Duration', align: 'end' },
  { id: 'actions', header: 'Actions', align: 'end' },
]

const SILENCE_DURATIONS: readonly SilenceDurationOption[] = [
  { label: '5 minutes', durationMs: 5 * 60_000 },
  { label: '15 minutes', durationMs: 15 * 60_000 },
  { label: '30 minutes', durationMs: 30 * 60_000 },
  { label: '1 hour', durationMs: 60 * 60_000 },
  { label: '2 hours', durationMs: 120 * 60_000 },
]

const DEFAULT_SILENCE_DURATION_MS = 15 * 60_000

const padTwo = (value: number): string => String(value).padStart(2, '0')

function formatAlertDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1_000))
  const hours = Math.floor(totalSeconds / 3_600)
  const minutes = Math.floor((totalSeconds % 3_600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${hours}h ${padTwo(minutes)}m ${padTwo(seconds)}s`
  }
  if (minutes > 0) {
    return `${minutes}m ${padTwo(seconds)}s`
  }
  return `${seconds}s`
}

function isAlertFilter(value: string): value is AlertFilter {
  return FILTER_ORDER.some((filter) => filter === value)
}

function formatNewAlertsAnnouncement(newAlerts: readonly Alert[]): string {
  if (newAlerts.length === 0) return ''
  if (newAlerts.length === 1) {
    const [first] = newAlerts
    return `New ${first.severity} alert firing: ${first.name}.`
  }
  return `${newAlerts.length} new alerts firing: ${newAlerts.map((alert) => alert.name).join(', ')}.`
}

function renderStatusDetail(alert: Alert, now: number): string | null {
  switch (alert.status) {
    case 'firing':
      return null
    case 'acknowledged':
      return `Acked after ${formatAlertDuration(Math.max(0, alert.acknowledgedAt - alert.firedAt))}`
    case 'silenced': {
      const remaining = selectSilenceRemainingMs(alert, now) ?? 0
      return remaining > 0 ? `${formatAlertDuration(remaining)} left` : 'Silence expired'
    }
    case 'resolved':
      return alert.acknowledgedAt !== undefined ? 'Acknowledged before resolve' : null
    default:
      return assertNever(alert)
  }
}

export function AlertsInbox({
  exercise,
  now,
  onRefresh,
  onAcknowledge,
  onSilence,
  onDismissError,
}: AlertsInboxProps) {
  const headingId = useId()
  const durationSelectId = useId()
  const [filter, setFilter] = useState<AlertFilter>('firing')
  const [silenceTargetId, setSilenceTargetId] = useState<AlertId | null>(null)
  const [silenceDurationMs, setSilenceDurationMs] = useState<number>(DEFAULT_SILENCE_DURATION_MS)
  const [silenceReason, setSilenceReason] = useState('')
  const [reasonError, setReasonError] = useState<string | undefined>(undefined)

  const alerts = selectAttemptAlerts(exercise)
  const counts = selectAlertCounts(alerts)
  const silenceTarget =
    silenceTargetId === null
      ? null
      : (alerts.find((alert) => alert.id === silenceTargetId && alert.status !== 'resolved') ??
        null)

  const [tracked, setTracked] = useState<{
    readonly seenFiringIds: readonly AlertId[]
    readonly announcement: string
  }>(() => ({
    seenFiringIds: alerts.filter((alert) => alert.status === 'firing').map((alert) => alert.id),
    announcement: '',
  }))

  const currentFiring = alerts.filter((alert) => alert.status === 'firing')
  const currentFiringIds = currentFiring.map((alert) => alert.id)
  const firingIdsChanged =
    currentFiringIds.length !== tracked.seenFiringIds.length ||
    currentFiringIds.some((id, index) => tracked.seenFiringIds[index] !== id)

  if (firingIdsChanged) {
    const newlyFiring = currentFiring.filter((alert) => !tracked.seenFiringIds.includes(alert.id))
    setTracked({
      seenFiringIds: currentFiringIds,
      announcement:
        newlyFiring.length > 0 ? formatNewAlertsAnnouncement(newlyFiring) : tracked.announcement,
    })
  }

  const isRunningAttempt =
    exercise.phase.status === 'active' && exercise.phase.attempt.state.status === 'running'
  const isRefreshing = exercise.alerts.sync.status === 'loading'

  const openSilenceDialog = (alert: Alert) => {
    setSilenceTargetId(alert.id)
    setSilenceDurationMs(DEFAULT_SILENCE_DURATION_MS)
    setSilenceReason('')
    setReasonError(undefined)
  }

  const closeSilenceDialog = () => {
    setSilenceTargetId(null)
    setReasonError(undefined)
  }

  const handleSilenceSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (silenceTarget === null) return
    const trimmedReason = silenceReason.trim()
    if (trimmedReason.length === 0) {
      setReasonError('Enter a reason for silencing this alert.')
      return
    }
    onSilence(silenceTarget.id, silenceDurationMs, trimmedReason)
    closeSilenceDialog()
  }

  const buildRows = (visibleAlerts: readonly Alert[]): readonly TableRow[] =>
    visibleAlerts.map((alert) => {
      const severity = SEVERITY_META[alert.severity]
      const status = STATUS_META[alert.status]
      const source = SOURCE_META[alert.source]
      const statusDetail = renderStatusDetail(alert, now)
      const labelEntries = Object.entries(alert.labels).sort(([left], [right]) =>
        left.localeCompare(right)
      )
      const pendingKind = selectPendingAlertAction(exercise, alert.id)
      const canAck = canAcknowledgeAlert(exercise, alert)
      const canSilence = canSilenceAlert(exercise, alert)
      const durationMs = selectAlertFiringDurationMs(alert, now)

      return {
        id: alert.id,
        cells: {
          alert: (
            <div className={styles.alertCell}>
              <span className={styles.alertName}>{alert.name}</span>
              {alert.annotations.summary.length > 0 && (
                <p className={styles.summary}>{alert.annotations.summary}</p>
              )}
              {alert.annotations.description.length > 0 && (
                <p className={styles.description}>{alert.annotations.description}</p>
              )}
              {labelEntries.length > 0 && (
                <ul className={styles.labels} aria-label={`Labels for ${alert.name}`}>
                  {labelEntries.map(([key, value]) => (
                    <li key={key} className={styles.labelChip}>
                      <code>
                        {key}={value}
                      </code>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
          severity: <Badge tone={severity.tone}>{severity.label}</Badge>,
          status: (
            <div className={styles.statusCell}>
              <Badge tone={status.tone}>{status.label}</Badge>
              {statusDetail !== null && <span className={styles.meta}>{statusDetail}</span>}
            </div>
          ),
          source: <Badge tone={source.tone}>{source.label}</Badge>,
          duration: <time className={styles.duration}>{formatAlertDuration(durationMs)}</time>,
          actions:
            !isRunningAttempt || alert.status === 'resolved' ? (
              <span className={styles.meta}>
                {alert.status === 'resolved' ? 'Resolved' : 'Read-only'}
              </span>
            ) : (
              <div className={styles.actions}>
                {alert.status === 'firing' && (
                  <Button
                    variant="secondary"
                    size="small"
                    disabled={!canAck}
                    aria-label={`Acknowledge ${alert.name}`}
                    onClick={() => onAcknowledge(alert.id)}
                  >
                    {pendingKind === 'ack' ? 'Acknowledging…' : 'Acknowledge'}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="small"
                  disabled={!canSilence}
                  aria-label={`Silence ${alert.name}`}
                  onClick={() => openSilenceDialog(alert)}
                >
                  {pendingKind === 'silence' ? 'Silencing…' : 'Silence'}
                </Button>
              </div>
            ),
        },
      }
    })

  const tabs: readonly TabItem[] = FILTER_ORDER.map((tabFilter) => {
    const visibleAlerts = tabFilter === filter ? selectFilteredAlerts(alerts, tabFilter) : []
    return {
      id: tabFilter,
      label: `${FILTER_LABELS[tabFilter]} (${counts[tabFilter]})`,
      panel:
        tabFilter !== filter ? null : visibleAlerts.length === 0 ? (
          <p className={styles.empty}>{EMPTY_MESSAGES[tabFilter]}</p>
        ) : (
          <Table
            caption={`${FILTER_LABELS[tabFilter]} alerts (${visibleAlerts.length})`}
            columns={ALERT_COLUMNS}
            rows={buildRows(visibleAlerts)}
            rowHeader="alert"
          />
        ),
    }
  })

  return (
    <Card as="section" aria-labelledby={headingId}>
      <div className={styles.body}>
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <Heading level={2} id={headingId}>
              Alerts inbox
            </Heading>
            <Badge tone={counts.firing > 0 ? 'danger' : 'success'}>{counts.firing} firing</Badge>
          </div>
          {onRefresh && (
            <Button
              variant="secondary"
              size="small"
              disabled={isRefreshing || exercise.phase.status !== 'active'}
              onClick={onRefresh}
            >
              {isRefreshing ? 'Refreshing…' : 'Refresh alerts'}
            </Button>
          )}
        </div>

        <div
          className={styles.srOnly}
          role="log"
          aria-live="polite"
          aria-atomic="true"
          aria-label="Alert notifications"
        >
          {tracked.announcement}
        </div>

        {exercise.alerts.error !== null && (
          <div className={styles.errorBanner} role="alert">
            <p className={styles.errorText}>{exercise.alerts.error.message}</p>
            {onDismissError && (
              <Button variant="secondary" size="small" onClick={onDismissError}>
                Dismiss
              </Button>
            )}
          </div>
        )}

        <Tabs
          label="Filter alerts by status"
          tabs={tabs}
          selected={filter}
          onSelect={(next) => {
            if (isAlertFilter(next)) setFilter(next)
          }}
        />
      </div>

      <Dialog
        open={silenceTarget !== null}
        onClose={closeSilenceDialog}
        title={silenceTarget ? `Silence ${silenceTarget.name}` : 'Silence alert'}
      >
        {silenceTarget && (
          <form className={styles.dialogForm} onSubmit={handleSilenceSubmit} noValidate>
            {silenceTarget.annotations.summary.length > 0 && (
              <p className={styles.dialogContext}>{silenceTarget.annotations.summary}</p>
            )}
            <div className={styles.fieldGroup}>
              <label htmlFor={durationSelectId} className={styles.fieldLabel}>
                Duration
              </label>
              <select
                id={durationSelectId}
                className={styles.select}
                value={String(silenceDurationMs)}
                onChange={(event) => {
                  const parsed = Number(event.target.value)
                  if (Number.isInteger(parsed) && parsed > 0) {
                    setSilenceDurationMs(parsed)
                  }
                }}
              >
                {SILENCE_DURATIONS.map((option) => (
                  <option key={option.durationMs} value={String(option.durationMs)}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <Field
              label="Reason"
              hint="Explain why this alert is being silenced."
              error={reasonError}
              value={silenceReason}
              onChange={(event) => {
                setSilenceReason(event.target.value)
                if (reasonError !== undefined) setReasonError(undefined)
              }}
              required
            />
            <div className={styles.dialogActions}>
              <Button variant="secondary" onClick={closeSilenceDialog}>
                Cancel
              </Button>
              <Button type="submit">Create silence</Button>
            </div>
          </form>
        )}
      </Dialog>
    </Card>
  )
}
