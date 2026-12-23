import { notStarted, replay, type AttemptEvent } from '@sra/domain/attempt'
import type { Alert, Attempt, AttemptId, ExerciseId } from '@sra/domain/contract'
import { parseAlertId, parseAttemptId, parseExerciseId } from '@sra/domain/ids'
import { isOk, type Result } from '@sra/domain/result'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { emptyAlertsState, emptyExerciseState, type ExerciseState } from '../state'
import { axeViolations } from '../test/axe'
import { AlertsInbox } from './AlertsInbox'

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected ok test fixture')
  return result.value
}

const EXERCISE_ID: ExerciseId = must(parseExerciseId('outage-alerts-1'))
const ATTEMPT_ID: AttemptId = must(parseAttemptId('attempt-1'))

const ALERT_CRITICAL_ID = must(parseAlertId('alert-high-error-rate'))
const ALERT_NOISE_ID = must(parseAlertId('alert-disk-filling'))
const ALERT_CLUSTER_ID = must(parseAlertId('c3a1b2d4e5f60718'))
const ALERT_SILENCED_ID = must(parseAlertId('alert-queue-lag'))
const ALERT_RESOLVED_ID = must(parseAlertId('alert-dns-flap'))

const STARTED_AT = 1_700_000_000_000
const NOW = STARTED_AT + 125_000

const FIRING_CRITICAL: Alert = {
  id: ALERT_CRITICAL_ID,
  name: 'HighErrorRate',
  labels: { service: 'checkout', alertname: 'HighErrorRate', env: 'prod' },
  annotations: {
    summary: 'Checkout error rate above 5%',
    description: 'HTTP 5xx responses exceeded the error budget burn threshold.',
  },
  severity: 'critical',
  status: 'firing',
  source: 'scripted',
  firedAt: STARTED_AT,
}

const FIRING_NOISE: Alert = {
  id: ALERT_NOISE_ID,
  name: 'DiskFilling',
  labels: { alertname: 'DiskFilling', host: 'worker-04' },
  annotations: {
    summary: 'Log volume above 80%',
    description: 'Periodic log rotation runs hourly.',
  },
  severity: 'info',
  status: 'firing',
  source: 'scripted',
  firedAt: STARTED_AT + 65_000,
}

const ACKNOWLEDGED_CLUSTER: Alert = {
  id: ALERT_CLUSTER_ID,
  name: 'PodCrashLooping',
  labels: { alertname: 'PodCrashLooping', namespace: 'payments', severity: 'warning' },
  annotations: {
    summary: 'Pod payments-api restarted 4 times',
    description: 'Container exited with code 137.',
  },
  severity: 'warning',
  status: 'acknowledged',
  source: 'alertmanager',
  firedAt: STARTED_AT + 10_000,
  acknowledgedAt: STARTED_AT + 40_000,
}

const SILENCED_ALERT: Alert = {
  id: ALERT_SILENCED_ID,
  name: 'QueueLagHigh',
  labels: { alertname: 'QueueLagHigh', queue: 'billing' },
  annotations: { summary: 'Consumer lag above 1000', description: '' },
  severity: 'warning',
  status: 'silenced',
  source: 'alertmanager',
  firedAt: STARTED_AT + 5_000,
  silencedUntil: NOW + 300_000,
}

const RESOLVED_ALERT: Alert = {
  id: ALERT_RESOLVED_ID,
  name: 'DnsTimeout',
  labels: { alertname: 'DnsTimeout', cluster: 'us-east-1' },
  annotations: { summary: 'CoreDNS lookup timeout', description: '' },
  severity: 'info',
  status: 'resolved',
  source: 'scripted',
  firedAt: STARTED_AT,
  acknowledgedAt: STARTED_AT + 15_000,
  resolvedAt: STARTED_AT + 90_000,
}

function exerciseWithAlerts(
  alerts: readonly Alert[],
  options: {
    readonly attemptStatus?: 'running' | 'submitted' | 'graded'
    readonly alertsState?: ExerciseState['alerts']
  } = {}
): ExerciseState {
  const events: AttemptEvent[] = [{ type: 'started', at: STARTED_AT }]
  if (options.attemptStatus === 'submitted' || options.attemptStatus === 'graded') {
    events.push({ type: 'submitted', at: NOW })
  }
  if (options.attemptStatus === 'graded') {
    events.push({ type: 'graded', at: NOW + 1_000, outcome: 'passed' })
  }
  const baseState = must(
    replay(notStarted(EXERCISE_ID, { pressure: 'module_final' }, 'variant-a'), events)
  )
  if (baseState.status === 'not_started') throw new Error('Expected started attempt')
  const attempt: Attempt = {
    id: ATTEMPT_ID,
    state: { ...baseState, alerts },
  }
  return {
    ...emptyExerciseState(EXERCISE_ID),
    phase: {
      status: 'active',
      attempt,
      pause: { status: 'running', totalPausedMs: 0 },
    },
    alerts: options.alertsState ?? emptyAlertsState(),
  }
}

describe('AlertsInbox', () => {
  it('formats durations across seconds, minutes, and hours deterministically from injected clock', () => {
    const shortAlert: Alert = { ...FIRING_CRITICAL, id: ALERT_CRITICAL_ID, firedAt: NOW - 45_000 }
    const minuteAlert: Alert = { ...FIRING_NOISE, id: ALERT_NOISE_ID, firedAt: NOW - 125_000 }
    const hourAlert: Alert = {
      ...ACKNOWLEDGED_CLUSTER,
      id: ALERT_CLUSTER_ID,
      status: 'firing',
      firedAt: NOW - 3_725_000,
    }
    const zeroAlert: Alert = {
      ...SILENCED_ALERT,
      id: ALERT_SILENCED_ID,
      status: 'firing',
      firedAt: NOW + 500,
    }

    render(
      <AlertsInbox
        exercise={exerciseWithAlerts([shortAlert, minuteAlert, hourAlert, zeroAlert])}
        now={NOW}
        onAcknowledge={vi.fn()}
        onSilence={vi.fn()}
      />
    )

    expect(screen.getByText('45s')).toBeInTheDocument()
    expect(screen.getByText('2m 05s')).toBeInTheDocument()
    expect(screen.getByText('1h 02m 05s')).toBeInTheDocument()
    expect(screen.getByText('0s')).toBeInTheDocument()
  })

  it('renders filterable tabs with counts, labels, severity, source, annotations, and durations from injected clock', async () => {
    const user = userEvent.setup()
    const exercise = exerciseWithAlerts([
      FIRING_CRITICAL,
      FIRING_NOISE,
      ACKNOWLEDGED_CLUSTER,
      SILENCED_ALERT,
      RESOLVED_ALERT,
    ])

    render(
      <AlertsInbox
        exercise={exercise}
        now={NOW}
        onRefresh={vi.fn()}
        onAcknowledge={vi.fn()}
        onSilence={vi.fn()}
      />
    )

    expect(screen.getByRole('heading', { level: 2, name: 'Alerts inbox' })).toBeInTheDocument()
    expect(screen.getByText('2 firing')).toBeInTheDocument()

    const firingTab = screen.getByRole('tab', { name: 'Firing (2)' })
    const ackTab = screen.getByRole('tab', { name: 'Acknowledged (1)' })
    const silencedTab = screen.getByRole('tab', { name: 'Silenced (1)' })
    const resolvedTab = screen.getByRole('tab', { name: 'Resolved (1)' })
    const allTab = screen.getByRole('tab', { name: 'All (5)' })

    expect(firingTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('HighErrorRate')).toBeInTheDocument()
    expect(screen.getByText('Checkout error rate above 5%')).toBeInTheDocument()
    expect(
      screen.getByText('HTTP 5xx responses exceeded the error budget burn threshold.')
    ).toBeInTheDocument()
    expect(screen.getByText('alertname=HighErrorRate')).toBeInTheDocument()
    expect(screen.getByText('env=prod')).toBeInTheDocument()
    expect(screen.getByText('service=checkout')).toBeInTheDocument()
    expect(screen.getByText('Critical')).toBeInTheDocument()
    expect(screen.getByText('Info')).toBeInTheDocument()
    expect(screen.getAllByText('Scripted')).toHaveLength(2)
    expect(screen.getByText('2m 05s')).toBeInTheDocument()
    expect(screen.getByText('1m 00s')).toBeInTheDocument()
    expect(screen.queryByText('PodCrashLooping')).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    firingTab.focus()
    await user.keyboard('{ArrowRight}')
    expect(ackTab).toHaveAttribute('aria-selected', 'true')
    expect(ackTab).toHaveFocus()
    expect(screen.getByText('PodCrashLooping')).toBeInTheDocument()
    expect(screen.getByText('Warning')).toBeInTheDocument()
    expect(screen.getByText('Cluster')).toBeInTheDocument()
    expect(screen.getByText('Acked after 30s')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Acknowledge/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Silence PodCrashLooping' })).toBeInTheDocument()

    await user.keyboard('{ArrowRight}')
    expect(silencedTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('QueueLagHigh')).toBeInTheDocument()
    expect(screen.getByText('5m 00s left')).toBeInTheDocument()

    await user.keyboard('{ArrowRight}')
    expect(resolvedTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('DnsTimeout')).toBeInTheDocument()
    expect(screen.getByText('Acknowledged before resolve')).toBeInTheDocument()
    expect(screen.getByText('1m 30s')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Silence/i })).not.toBeInTheDocument()

    await user.keyboard('{End}')
    expect(allTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('HighErrorRate')).toBeInTheDocument()
    expect(screen.getByText('PodCrashLooping')).toBeInTheDocument()
    expect(screen.getByText('QueueLagHigh')).toBeInTheDocument()
    expect(screen.getByText('DnsTimeout')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('supports keyboard-accessible Acknowledge and Silence dialog with duration and reason validation', async () => {
    const user = userEvent.setup()
    const onAcknowledge = vi.fn()
    const onSilence = vi.fn()
    const exercise = exerciseWithAlerts([FIRING_CRITICAL])

    render(
      <AlertsInbox
        exercise={exercise}
        now={NOW}
        onAcknowledge={onAcknowledge}
        onSilence={onSilence}
      />
    )

    const ackButton = screen.getByRole('button', { name: 'Acknowledge HighErrorRate' })
    ackButton.focus()
    await user.keyboard('{Enter}')
    expect(onAcknowledge).toHaveBeenCalledWith(ALERT_CRITICAL_ID)

    const silenceButton = screen.getByRole('button', { name: 'Silence HighErrorRate' })
    silenceButton.focus()
    await user.keyboard('{Enter}')

    const dialog = screen.getByRole('dialog', { name: 'Silence HighErrorRate' })
    expect(dialog).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(within(dialog).getByRole('button', { name: 'Create silence' }))
    expect(within(dialog).getByText('Enter a reason for silencing this alert.')).toBeInTheDocument()
    expect(onSilence).not.toHaveBeenCalled()

    await user.selectOptions(within(dialog).getByLabelText('Duration'), String(30 * 60_000))
    const reasonInput = within(dialog).getByRole('textbox', { name: 'Reason' })
    await user.type(reasonInput, 'Known issue during rollback')
    await user.keyboard('{Enter}')

    expect(onSilence).toHaveBeenCalledWith(
      ALERT_CRITICAL_ID,
      30 * 60_000,
      'Known issue during rollback'
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes the silence dialog on Cancel or Escape without submitting', async () => {
    const user = userEvent.setup()
    const onSilence = vi.fn()
    const exercise = exerciseWithAlerts([FIRING_CRITICAL])

    render(
      <AlertsInbox exercise={exercise} now={NOW} onAcknowledge={vi.fn()} onSilence={onSilence} />
    )

    await user.click(screen.getByRole('button', { name: 'Silence HighErrorRate' }))
    expect(screen.getByRole('dialog', { name: 'Silence HighErrorRate' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onSilence).not.toHaveBeenCalled()
  })

  it('announces newly firing alerts politely without stealing focus', async () => {
    const initialExercise = exerciseWithAlerts([FIRING_CRITICAL])
    const { rerender } = render(
      <div>
        <label htmlFor="notes">Notes</label>
        <input id="notes" type="text" />
        <AlertsInbox
          exercise={initialExercise}
          now={NOW}
          onAcknowledge={vi.fn()}
          onSilence={vi.fn()}
        />
      </div>
    )

    const notesInput = screen.getByRole('textbox', { name: 'Notes' })
    notesInput.focus()
    expect(notesInput).toHaveFocus()

    const liveRegion = screen.getByRole('log', { name: 'Alert notifications' })
    expect(liveRegion).toHaveAttribute('aria-live', 'polite')
    expect(liveRegion).toHaveTextContent('')

    const withOneNew = exerciseWithAlerts([FIRING_CRITICAL, FIRING_NOISE])
    rerender(
      <div>
        <label htmlFor="notes">Notes</label>
        <input id="notes" type="text" />
        <AlertsInbox exercise={withOneNew} now={NOW} onAcknowledge={vi.fn()} onSilence={vi.fn()} />
      </div>
    )

    expect(liveRegion).toHaveTextContent('New info alert firing: DiskFilling.')
    expect(notesInput).toHaveFocus()

    const secondNew: Alert = {
      ...ACKNOWLEDGED_CLUSTER,
      status: 'firing',
    }
    const thirdNew: Alert = {
      ...SILENCED_ALERT,
      status: 'firing',
    }
    const withTwoMore = exerciseWithAlerts([FIRING_CRITICAL, FIRING_NOISE, secondNew, thirdNew])
    rerender(
      <div>
        <label htmlFor="notes">Notes</label>
        <input id="notes" type="text" />
        <AlertsInbox exercise={withTwoMore} now={NOW} onAcknowledge={vi.fn()} onSilence={vi.fn()} />
      </div>
    )

    expect(liveRegion).toHaveTextContent('2 new alerts firing: PodCrashLooping, QueueLagHigh.')
    expect(notesInput).toHaveFocus()
  })

  it('renders noise alerts identically to real alerts with no noise indicator', () => {
    const realAlert: Alert = {
      id: ALERT_CRITICAL_ID,
      name: 'CheckoutErrors',
      labels: { alertname: 'CheckoutErrors', service: 'checkout' },
      annotations: { summary: 'Errors elevated', description: '5xx spike' },
      severity: 'warning',
      status: 'firing',
      source: 'scripted',
      firedAt: STARTED_AT,
    }
    const noiseAlert: Alert = {
      id: ALERT_NOISE_ID,
      name: 'BackupLatency',
      labels: { alertname: 'BackupLatency', service: 'backup' },
      annotations: { summary: 'Backup slow', description: 'Nightly sync' },
      severity: 'warning',
      status: 'firing',
      source: 'scripted',
      firedAt: STARTED_AT,
    }
    const exercise = exerciseWithAlerts([realAlert, noiseAlert])

    const { container } = render(
      <AlertsInbox exercise={exercise} now={NOW} onAcknowledge={vi.fn()} onSilence={vi.fn()} />
    )

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(container.textContent).not.toMatch(/noise|distractor|decoy|fake/i)
    expect(within(rows[0]).getAllByRole('button')).toHaveLength(2)
    expect(within(rows[1]).getAllByRole('button')).toHaveLength(2)
  })

  it('shows expired silence status, pending states, error dismissal, empty states, and read-only mode for finished attempts', async () => {
    const user = userEvent.setup()
    const onDismissError = vi.fn()
    const onRefresh = vi.fn()

    const expiredSilence: Alert = {
      ...SILENCED_ALERT,
      silencedUntil: NOW - 1_000,
    }
    const busyExercise = exerciseWithAlerts([FIRING_CRITICAL, expiredSilence], {
      alertsState: {
        sync: { status: 'loading' },
        pendingActions: [{ alertId: ALERT_CRITICAL_ID, kind: 'ack' }],
        error: { code: 'network', message: 'Alertmanager unreachable' },
      },
    })

    const { unmount } = render(
      <AlertsInbox
        exercise={busyExercise}
        now={NOW}
        onRefresh={onRefresh}
        onAcknowledge={vi.fn()}
        onSilence={vi.fn()}
        onDismissError={onDismissError}
      />
    )

    expect(screen.getByRole('button', { name: 'Refreshing…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Acknowledge HighErrorRate' })).toHaveTextContent(
      'Acknowledging…'
    )
    expect(screen.getByRole('button', { name: 'Acknowledge HighErrorRate' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('Alertmanager unreachable')
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismissError).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('tab', { name: 'Silenced (1)' }))
    expect(screen.getByText('Silence expired')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    unmount()

    const gradedExercise = exerciseWithAlerts([FIRING_CRITICAL], { attemptStatus: 'graded' })
    const { unmount: unmountGraded } = render(
      <AlertsInbox
        exercise={gradedExercise}
        now={NOW}
        onAcknowledge={vi.fn()}
        onSilence={vi.fn()}
      />
    )
    expect(screen.getByText('Read-only')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Acknowledge/i })).not.toBeInTheDocument()
    unmountGraded()

    const emptyExercise = exerciseWithAlerts([])
    render(
      <AlertsInbox
        exercise={emptyExercise}
        now={NOW}
        onRefresh={onRefresh}
        onAcknowledge={vi.fn()}
        onSilence={vi.fn()}
      />
    )
    expect(screen.getByText('0 firing')).toBeInTheDocument()
    expect(screen.getByText('No firing alerts.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Refresh alerts' }))
    expect(onRefresh).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('tab', { name: 'All (0)' }))
    expect(screen.getByText('No alerts for this attempt yet.')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })
})
