import { useId, useState, type FormEvent } from 'react'

import { loadHumorBank, selectClosingHumor } from '@sra/content/jokes'
import type { HumorBank, HumorMoment } from '@sra/content/schema'
import type {
  Message,
  MessageId,
  Pressure,
  StatusPageStatus,
  StatusPageUpdate,
} from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'

import {
  canPostRoomMessage,
  isIncidentClosing,
  selectIncidentTimeline,
  selectLatestStatusUpdate,
  type ExerciseState,
} from '../state'
import { Badge, Button, Card, Field, Heading, type BadgeTone } from '../ui'
import styles from './IncidentRoom.module.css'

export type IncidentRoomProps = {
  readonly exercise: ExerciseState
  readonly pressure: Pressure
  readonly humorBank?: HumorBank | null
  readonly onPostMessage: (body: string, statusUpdate?: StatusPageUpdate) => void
  readonly onDismissError?: () => void
}

type BadgeMeta = {
  readonly label: string
  readonly tone: BadgeTone
}

const DEFAULT_HUMOR_BANK: HumorBank | null = (() => {
  const loaded = loadHumorBank()
  return loaded.kind === 'ok' ? loaded.value : null
})()

const STATUS_ORDER: readonly StatusPageStatus[] = [
  'investigating',
  'identified',
  'monitoring',
  'resolved',
]

const STATUS_META: Readonly<Record<StatusPageStatus, BadgeMeta>> = {
  investigating: { label: 'Investigating', tone: 'danger' },
  identified: { label: 'Identified', tone: 'accent' },
  monitoring: { label: 'Monitoring', tone: 'accent' },
  resolved: { label: 'Resolved', tone: 'success' },
}

function isStatusPageStatus(value: string): value is StatusPageStatus {
  return STATUS_ORDER.some((status) => status === value)
}

function formatUtcTimestamp(at: number): string {
  return `${new Date(at).toISOString().slice(11, 19)} UTC`
}

function senderLabel(message: Message): { readonly name: string; readonly role: string } {
  switch (message.sender.kind) {
    case 'stakeholder':
      return { name: message.sender.name, role: message.sender.role }
    case 'learner':
      return { name: 'You', role: 'On-call' }
    case 'system':
      return { name: 'System', role: 'Event' }
    default:
      return assertNever(message.sender)
  }
}

function senderBadgeTone(sender: Message['sender']): BadgeTone {
  switch (sender.kind) {
    case 'stakeholder':
      return 'neutral'
    case 'learner':
      return 'accent'
    case 'system':
      return 'neutral'
    default:
      return assertNever(sender)
  }
}

function formatIncomingAnnouncement(incoming: readonly Message[]): string {
  if (incoming.length === 0) return ''
  const latest = incoming[incoming.length - 1]
  if (latest === undefined) return ''
  const { name, role } = senderLabel(latest)
  return `${name} (${role}): ${latest.body}`
}

export function IncidentRoom({
  exercise,
  pressure,
  humorBank = DEFAULT_HUMOR_BANK,
  onPostMessage,
  onDismissError,
}: IncidentRoomProps) {
  const headingId = useId()
  const statusSelectId = useId()
  const [replyBody, setReplyBody] = useState('')
  const [replyError, setReplyError] = useState<string | undefined>(undefined)
  const [statusPhase, setStatusPhase] = useState<StatusPageStatus>('investigating')
  const [statusSummary, setStatusSummary] = useState('')
  const [statusError, setStatusError] = useState<string | undefined>(undefined)
  const [humorPreference, setHumorPreference] = useState<'default' | 'shown' | 'hidden'>('default')

  const timeline = selectIncidentTimeline(exercise)
  const latestStatus = selectLatestStatusUpdate(exercise)
  const canPost = canPostRoomMessage(exercise)
  const isPosting = exercise.room.post.status === 'posting'
  const isRunningAttempt =
    exercise.phase.status === 'active' && exercise.phase.attempt.state.status === 'running'
  const isPaused = exercise.phase.status === 'active' && exercise.phase.pause.status === 'paused'

  const [tracked, setTracked] = useState<{
    readonly seenIds: readonly MessageId[]
    readonly announcement: string
  }>(() => ({
    seenIds: timeline.map((message) => message.id),
    announcement: '',
  }))

  const currentIds = timeline.map((message) => message.id)
  const idsChanged =
    currentIds.length !== tracked.seenIds.length ||
    currentIds.some((id, index) => tracked.seenIds[index] !== id)

  if (idsChanged) {
    const incoming = timeline.filter(
      (message) => message.sender.kind !== 'learner' && !tracked.seenIds.includes(message.id)
    )
    setTracked({
      seenIds: currentIds,
      announcement:
        incoming.length > 0 ? formatIncomingAnnouncement(incoming) : tracked.announcement,
    })
  }

  const activeAttempt =
    exercise.phase.status === 'active' ||
    exercise.phase.status === 'restarting' ||
    exercise.phase.status === 'submitting'
      ? exercise.phase.attempt
      : null

  const closingEligible = isIncidentClosing(exercise)
  const closingMoment: HumorMoment =
    latestStatus?.statusUpdate.status === 'resolved' ? 'status_all_clear' : 'incident_resolved'
  const closingHumor =
    closingEligible && humorBank !== null && activeAttempt !== null
      ? selectClosingHumor(
          humorBank,
          `${activeAttempt.id}:${activeAttempt.state.variant}`,
          closingMoment
        )
      : null

  const isFinal = pressure !== 'practice'
  const humorVisible =
    closingHumor !== null &&
    (humorPreference === 'shown' || (humorPreference === 'default' && !isFinal))

  const handleReplySubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = replyBody.trim()
    if (trimmed.length === 0) {
      setReplyError('Enter a message to post to the incident room.')
      return
    }
    setReplyError(undefined)
    setReplyBody('')
    onPostMessage(trimmed)
  }

  const handleStatusSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = statusSummary.trim()
    if (trimmed.length === 0) {
      setStatusError('Enter a customer-facing summary for the status-page update.')
      return
    }
    setStatusError(undefined)
    setStatusSummary('')
    onPostMessage(trimmed, { status: statusPhase })
  }

  const statusHeaderBadge: BadgeMeta =
    latestStatus === null
      ? { label: 'Status page: No update yet', tone: 'neutral' }
      : {
          label: `Status page: ${STATUS_META[latestStatus.statusUpdate.status].label}`,
          tone: STATUS_META[latestStatus.statusUpdate.status].tone,
        }

  return (
    <Card as="section" aria-labelledby={headingId}>
      <div className={styles.body}>
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <Heading level={2} id={headingId}>
              Incident room
            </Heading>
            <Badge tone={statusHeaderBadge.tone}>{statusHeaderBadge.label}</Badge>
          </div>
          <Badge tone="neutral">
            {timeline.length} {timeline.length === 1 ? 'message' : 'messages'}
          </Badge>
        </div>

        <div
          className={styles.srOnly}
          role="log"
          aria-live="polite"
          aria-atomic="true"
          aria-label="Incident room notifications"
        >
          {tracked.announcement}
        </div>

        {exercise.room.error !== null && (
          <div className={styles.errorBanner} role="alert">
            <p className={styles.errorText}>{exercise.room.error.message}</p>
            {onDismissError && (
              <Button variant="secondary" size="small" onClick={onDismissError}>
                Dismiss
              </Button>
            )}
          </div>
        )}

        {isPaused && (
          <p className={styles.notice}>
            Incident timeline is paused. Stakeholder timers are stopped until you resume.
          </p>
        )}

        {timeline.length === 0 ? (
          <p className={styles.empty}>No incident room messages yet.</p>
        ) : (
          <ol className={styles.timeline} aria-label="Incident room timeline">
            {timeline.map((message) => {
              const { name, role } = senderLabel(message)
              const itemClass =
                message.sender.kind === 'learner'
                  ? `${styles.messageItem} ${styles.learnerMessage}`
                  : message.sender.kind === 'system'
                    ? `${styles.messageItem} ${styles.systemMessage}`
                    : `${styles.messageItem} ${styles.stakeholderMessage}`
              const statusMeta =
                message.statusUpdate !== undefined ? STATUS_META[message.statusUpdate.status] : null

              return (
                <li key={message.id} className={itemClass}>
                  <div className={styles.messageHeader}>
                    <div className={styles.senderMeta}>
                      <span className={styles.senderName}>{name}</span>
                      <Badge tone={senderBadgeTone(message.sender)}>{role}</Badge>
                      {statusMeta !== null && (
                        <Badge tone={statusMeta.tone}>Status: {statusMeta.label}</Badge>
                      )}
                    </div>
                    <time
                      dateTime={new Date(message.at).toISOString()}
                      className={styles.timestamp}
                    >
                      {formatUtcTimestamp(message.at)}
                    </time>
                  </div>
                  <p className={styles.messageBody}>{message.body}</p>
                </li>
              )
            })}
          </ol>
        )}

        {isRunningAttempt ? (
          <div className={styles.composers}>
            <form className={styles.composerForm} onSubmit={handleReplySubmit} noValidate>
              <Heading level={3} size="sm">
                Reply in room
              </Heading>
              <Field
                label="Room message"
                hint="Coordinate with stakeholders in the incident room."
                error={replyError}
                value={replyBody}
                onChange={(event) => {
                  setReplyBody(event.target.value)
                  if (replyError !== undefined) setReplyError(undefined)
                }}
                disabled={!canPost}
              />
              <div className={styles.formActions}>
                <Button type="submit" variant="secondary" disabled={!canPost}>
                  {isPosting ? 'Sending…' : 'Send message'}
                </Button>
              </div>
            </form>

            <form className={styles.composerForm} onSubmit={handleStatusSubmit} noValidate>
              <Heading level={3} size="sm">
                Status-page update
              </Heading>
              <div className={styles.fieldGroup}>
                <label htmlFor={statusSelectId} className={styles.fieldLabel}>
                  Status
                </label>
                <select
                  id={statusSelectId}
                  className={styles.select}
                  value={statusPhase}
                  disabled={!canPost}
                  onChange={(event) => {
                    if (isStatusPageStatus(event.target.value)) {
                      setStatusPhase(event.target.value)
                    }
                  }}
                >
                  {STATUS_ORDER.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_META[status].label}
                    </option>
                  ))}
                </select>
              </div>
              <Field
                label="Status-page summary"
                hint="Write a clear, customer-facing update. Status updates are recorded for grading."
                error={statusError}
                value={statusSummary}
                onChange={(event) => {
                  setStatusSummary(event.target.value)
                  if (statusError !== undefined) setStatusError(undefined)
                }}
                disabled={!canPost}
              />
              <div className={styles.formActions}>
                <Button type="submit" variant="primary" disabled={!canPost}>
                  {isPosting ? 'Publishing…' : 'Publish status update'}
                </Button>
              </div>
            </form>
          </div>
        ) : (
          <p className={styles.notice}>
            Incident room is read-only after submission. All messages and status updates remain
            visible for review.
          </p>
        )}

        {closingHumor !== null && (
          <aside className={styles.humorPanel} aria-label="Optional closing note">
            <div className={styles.humorHeader}>
              <Heading level={3} size="sm">
                Closing note (optional)
              </Heading>
              <Button
                variant="secondary"
                size="small"
                aria-expanded={humorVisible}
                onClick={() => setHumorPreference(humorVisible ? 'hidden' : 'shown')}
              >
                {humorVisible ? 'Hide closing note' : 'Show closing note'}
              </Button>
            </div>
            {humorVisible && (
              <div className={styles.humorBody}>
                <p className={styles.humorSpeaker}>
                  {closingHumor.speaker} — {closingHumor.role}
                </p>
                <p className={styles.humorLine}>{closingHumor.line}</p>
                <p className={styles.humorAlt}>
                  <span className={styles.humorAltLabel}>Plain-text description:</span>{' '}
                  {closingHumor.altText}
                </p>
              </div>
            )}
          </aside>
        )}
      </div>
    </Card>
  )
}
