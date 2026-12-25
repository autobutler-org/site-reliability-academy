import { useId, useState, type FormEvent } from 'react'

import type {
  ApiError,
  PostmortemCheckResult,
  PreventionStatus,
  RematchRecord,
  RematchSubmission,
} from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'

import { POSTMORTEM_RUBRIC } from '../course/lessons/phase4'
import {
  debriefStepsForAct,
  findBlameLanguage,
  knownPrevention,
  selectDebriefAttempt,
  selectPostmortemRecord,
  selectRematchBundle,
  type DebriefStage,
  type DebriefState,
  type DebriefStep,
  type ExerciseState,
  type Handoff,
  type PostmortemDraft,
  type PostmortemRecord,
  type PostmortemSection,
  type PreventionCheck,
  type RematchIncident,
} from '../state'
import { Badge, Button, Card, Field, Heading, type BadgeTone, type HeadingLevel } from '../ui'
import styles from './DebriefPanel.module.css'
import { formatElapsedMs } from './exerciseModel'

export type DebriefPanelProps = {
  readonly exercise: ExerciseState
  readonly actNumber: number
  readonly incident: RematchIncident
  readonly onPostmortemChange: (draft: PostmortemDraft) => void
  readonly onSubmitPostmortem: () => void
  readonly onConfirmReview: () => void
  readonly onRematchChange: (comparison: RematchSubmission) => void
  readonly onSubmitRematch: () => void
  readonly onCheckPrevention: () => void
  readonly onToggleActionItem: (index: number, done: boolean) => void
  readonly onDismissError: () => void
}

export type HandoffCardProps = {
  readonly from: string
  readonly handoff: Handoff
  readonly onToggleActionItem: (index: number, done: boolean) => void
}

type BadgeMeta = {
  readonly label: string
  readonly tone: BadgeTone
}

const STEP_LABEL: Readonly<Record<DebriefStep, string>> = {
  outage: 'Outage',
  debrief: 'Debrief',
  rematch: 'Rematch',
  prevention: 'Prevention',
}

const STAGE_BADGE: Readonly<Record<DebriefStage, BadgeMeta>> = {
  outage: { label: 'Opens when you pass the outage', tone: 'neutral' },
  debrief: { label: 'Debrief', tone: 'accent' },
  rematch: { label: 'Rematch', tone: 'accent' },
  prevention: { label: 'Prevention', tone: 'accent' },
  closed: { label: 'Debrief complete', tone: 'success' },
}

const SECTION_LABEL: Readonly<Record<PostmortemSection, string>> = {
  summary: 'Summary',
  impact: 'User impact and error budget spent',
  timeline: 'Timeline',
  contributingFactors: 'Contributing factors',
  actionItems: 'Action items',
  handoffNote: 'Handoff note',
}

const PREVENTION_BADGE: Readonly<Record<PreventionStatus['status'], BadgeMeta>> = {
  not_submitted: { label: 'No commit yet', tone: 'neutral' },
  pending: { label: 'Replay pending', tone: 'accent' },
  caught: { label: 'Caught', tone: 'success' },
  missed: { label: 'Not caught', tone: 'danger' },
}

function formatUtc(at: number): string {
  return `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

function formatUtcClock(at: number): string {
  return `${new Date(at).toISOString().slice(11, 16)} UTC`
}

function shortSha(commitSha: string): string {
  return commitSha.slice(0, 7)
}

function withRow<T>(rows: readonly T[], index: number, next: T): readonly T[] {
  return rows.map((row, position) => (position === index ? next : row))
}

function withoutRow<T>(rows: readonly T[], index: number): readonly T[] {
  return rows.filter((_, position) => position !== index)
}

function TextArea({
  label,
  hint,
  value,
  disabled,
  readOnly,
  tall,
  onChange,
}: {
  readonly label: string
  readonly hint: string
  readonly value: string
  readonly disabled?: boolean
  readonly readOnly?: boolean
  readonly tall?: boolean
  readonly onChange?: (value: string) => void
}) {
  const id = useId()
  const hintId = `${id}-hint`
  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <p id={hintId} className={styles.hint}>
        {hint}
      </p>
      <textarea
        id={id}
        className={tall ? `${styles.textarea} ${styles.tall}` : styles.textarea}
        aria-describedby={hintId}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        onChange={(event) => onChange?.(event.target.value)}
      />
    </div>
  )
}

function TextRows({
  legend,
  hint,
  rowName,
  rows,
  disabled,
  onChange,
}: {
  readonly legend: string
  readonly hint: string
  readonly rowName: string
  readonly rows: readonly string[]
  readonly disabled: boolean
  readonly onChange: (rows: readonly string[]) => void
}) {
  return (
    <fieldset className={styles.rows}>
      <legend className={styles.fieldLabel}>{legend}</legend>
      <p className={styles.hint}>{hint}</p>
      {rows.map((row, index) => (
        <div key={index} className={styles.row}>
          <div className={styles.rowWide}>
            <Field
              label={`${rowName} ${index + 1}`}
              type="text"
              value={row}
              disabled={disabled}
              onChange={(event) => onChange(withRow(rows, index, event.target.value))}
            />
          </div>
          {rows.length > 1 && (
            <Button
              variant="secondary"
              size="small"
              disabled={disabled}
              aria-label={`Remove ${rowName.toLowerCase()} ${index + 1}`}
              onClick={() => onChange(withoutRow(rows, index))}
            >
              Remove
            </Button>
          )}
        </div>
      ))}
      <div>
        <Button
          variant="secondary"
          size="small"
          disabled={disabled}
          onClick={() => onChange([...rows, ''])}
        >
          Add {rowName.toLowerCase()}
        </Button>
      </div>
    </fieldset>
  )
}

function ErrorBanner({
  error,
  onDismiss,
}: {
  readonly error: ApiError
  readonly onDismiss: () => void
}) {
  return (
    <div className={styles.errorBanner} role="alert">
      <p className={styles.errorText}>{error.message}</p>
      <Button variant="secondary" size="small" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  )
}

function CheckResults({
  result,
  level,
}: {
  readonly result: PostmortemCheckResult
  readonly level: HeadingLevel
}) {
  const passed = result.outcome === 'passed'
  return (
    <div className={styles.block} role="status">
      <div className={styles.blockHeader}>
        <Heading level={level} size="sm">
          Structure checks
        </Heading>
        <Badge tone={passed ? 'success' : 'danger'}>
          {passed ? 'Structure complete' : 'Structure incomplete'}
        </Badge>
      </div>
      <ul className={styles.checkList}>
        {result.checks.map((check) => (
          <li key={check.id} className={styles.checkItem}>
            <Badge tone={check.passed ? 'success' : 'danger'}>
              {check.passed ? 'Yes' : 'Not yet'}
            </Badge>
            <span>{check.message}</span>
          </li>
        ))}
      </ul>
      <p className={styles.hint}>
        Checked {formatUtc(result.checkedAt)}. These checks look at structure only: the rubric below
        is how the writing is judged.
      </p>
    </div>
  )
}

function RubricGuidance() {
  return (
    <div className={styles.block}>
      <Heading level={4} size="sm">
        Review it against the postmortem rubric
      </Heading>
      <p className={styles.blameless}>
        Blaming a colleague is never an acceptable root cause. Name the conditions that made the
        outage possible, bigger or longer, and what each person did, saw or decided.
      </p>
      <ul className={styles.rubricList}>
        {POSTMORTEM_RUBRIC.map((item) => (
          <li key={item.id}>
            <span className={styles.rubricCheck}>{item.check}</span>
            <span className={styles.hint}> Yes when: {item.yesWhen}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function PostmortemForm({
  debrief,
  actNumber,
  startedAt,
  onChange,
  onSubmit,
  onConfirm,
  onDismissError,
}: {
  readonly debrief: Extract<DebriefState, { readonly stage: 'debrief' }>
  readonly actNumber: number
  readonly startedAt: number | null
  readonly onChange: (draft: PostmortemDraft) => void
  readonly onSubmit: () => void
  readonly onConfirm: () => void
  readonly onDismissError: () => void
}) {
  const blamelessId = useId()
  const blamelessErrorId = useId()
  const [blameless, setBlameless] = useState(false)
  const [confirmError, setConfirmError] = useState(false)
  const { draft, result } = debrief
  const busy = debrief.submit.status === 'submitting'
  const findings = findBlameLanguage(draft)
  const nextStep = debriefStepsForAct(actNumber).includes('rematch')
    ? 'Continue to the rematch'
    : 'Close the debrief'

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSubmit()
  }

  const handleConfirm = () => {
    setConfirmError(!blameless)
    if (blameless) onConfirm()
  }

  return (
    <div className={styles.stage}>
      <Heading level={3}>Blameless postmortem</Heading>
      <p className={styles.notice}>
        Write this one yourself. AI assistants stay off for the postmortem, as they were for the
        outage.
      </p>
      <dl className={styles.metaList}>
        <div className={styles.metaRow}>
          <dt>Linked attempt</dt>
          <dd className={styles.mono}>{debrief.attemptId}</dd>
        </div>
      </dl>

      {debrief.error !== null && <ErrorBanner error={debrief.error} onDismiss={onDismissError} />}

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <Field
          label="Commit SHA (optional)"
          hint="The full hash of the commit in your repository that holds your fix, if there is one."
          type="text"
          value={draft.commitSha}
          disabled={busy}
          onChange={(event) => onChange({ ...draft, commitSha: event.target.value })}
        />
        <TextArea
          label={SECTION_LABEL.summary}
          hint="Two or three sentences: what users could not do, for how long, what set it off and what ended it."
          value={draft.summary}
          disabled={busy}
          onChange={(summary) => onChange({ ...draft, summary })}
        />
        <TextArea
          label={SECTION_LABEL.impact}
          hint="Who was affected and how many, what they saw, and how much of the error budget the outage spent."
          value={draft.impact}
          disabled={busy}
          onChange={(impact) => onChange({ ...draft, impact })}
        />

        <fieldset className={styles.rows}>
          <legend className={styles.fieldLabel}>{SECTION_LABEL.timeline}</legend>
          <p className={styles.hint}>
            From the first effect on users to recovery, in time order: when it started, how it was
            detected, each mitigation tried, and when it ended.
          </p>
          {draft.timeline.map((entry, index) => (
            <div key={index} className={styles.row}>
              <Field
                label={`Entry ${index + 1}: minutes after the start`}
                hint={
                  startedAt === null
                    ? undefined
                    : formatUtcClock(startedAt + entry.minutesIn * 60_000)
                }
                type="number"
                min={0}
                step={1}
                value={entry.minutesIn}
                disabled={busy}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    timeline: withRow(draft.timeline, index, {
                      ...entry,
                      minutesIn: Number(event.target.value),
                    }),
                  })
                }
              />
              <div className={styles.rowWide}>
                <Field
                  label={`Entry ${index + 1}: what happened, was seen or was decided`}
                  type="text"
                  value={entry.description}
                  disabled={busy}
                  onChange={(event) =>
                    onChange({
                      ...draft,
                      timeline: withRow(draft.timeline, index, {
                        ...entry,
                        description: event.target.value,
                      }),
                    })
                  }
                />
              </div>
              {draft.timeline.length > 1 && (
                <Button
                  variant="secondary"
                  size="small"
                  disabled={busy}
                  aria-label={`Remove timeline entry ${index + 1}`}
                  onClick={() =>
                    onChange({ ...draft, timeline: withoutRow(draft.timeline, index) })
                  }
                >
                  Remove
                </Button>
              )}
            </div>
          ))}
          <div>
            <Button
              variant="secondary"
              size="small"
              disabled={busy}
              onClick={() =>
                onChange({
                  ...draft,
                  timeline: [
                    ...draft.timeline,
                    {
                      minutesIn: draft.timeline[draft.timeline.length - 1]?.minutesIn ?? 0,
                      description: '',
                    },
                  ],
                })
              }
            >
              Add timeline entry
            </Button>
          </div>
        </fieldset>

        <TextRows
          legend={SECTION_LABEL.contributingFactors}
          hint="Conditions that were true before the trigger and are still true now. For each: did it make the outage possible, bigger or longer? There is no single root cause, and a person is never one."
          rowName="Contributing factor"
          rows={draft.contributingFactors}
          disabled={busy}
          onChange={(contributingFactors) => onChange({ ...draft, contributingFactors })}
        />
        <TextRows
          legend={SECTION_LABEL.actionItems}
          hint="One owner, what changes, “done when” a check someone else can run, and a due date. Say which contributing factor each one changes."
          rowName="Action item"
          rows={draft.actionItems}
          disabled={busy}
          onChange={(actionItems) => onChange({ ...draft, actionItems })}
        />
        <TextArea
          label={SECTION_LABEL.handoffNote}
          hint="What whoever picks this up next needs to know. It stays in this browser and is shown to you at the start of the next module, with any action items still open."
          value={draft.handoffNote}
          disabled={busy}
          onChange={(handoffNote) => onChange({ ...draft, handoffNote })}
        />

        <div className={styles.block} role="status" aria-label="Blameless language check">
          {findings.length === 0 ? (
            <p className={styles.hint}>
              Blameless language check: nothing flagged. It looks for “should have”, “failed to”,
              “forgot”, “careless” and “human error”.
            </p>
          ) : (
            <>
              <p className={styles.blameless}>
                Rewrite these before submitting. Say what happened and what made it possible, not
                who to be angry with.
              </p>
              <ul className={styles.findingList}>
                {findings.map((finding) => (
                  <li key={`${finding.section}:${finding.phrase}`}>
                    “{finding.phrase}” in {SECTION_LABEL[finding.section]}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className={styles.actions}>
          <Button type="submit" disabled={busy}>
            {busy ? 'Checking…' : result === null ? 'Submit postmortem' : 'Submit postmortem again'}
          </Button>
        </div>
      </form>

      {result !== null && <CheckResults result={result} level={4} />}
      <RubricGuidance />

      {result?.outcome === 'passed' && (
        <div className={styles.block}>
          <label htmlFor={blamelessId} className={styles.checkboxLabel}>
            <input
              id={blamelessId}
              type="checkbox"
              className={styles.checkbox}
              checked={blameless}
              aria-describedby={confirmError ? blamelessErrorId : undefined}
              aria-invalid={confirmError || undefined}
              onChange={(event) => {
                setBlameless(event.target.checked)
                setConfirmError(false)
              }}
            />
            I read it against the rubric, and no sentence blames a person, a team or a customer
          </label>
          {confirmError && (
            <p id={blamelessErrorId} className={styles.errorText}>
              Read the postmortem against the rubric and tick the box before moving on.
            </p>
          )}
          <div className={styles.actions}>
            <Button disabled={busy} onClick={handleConfirm}>
              {nextStep}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function PostmortemSummary({ record }: { readonly record: PostmortemRecord }) {
  const { draft, result } = record
  return (
    <details className={styles.details}>
      <summary className={styles.detailsSummary}>Your postmortem</summary>
      <div className={styles.detailsBody}>
        <dl className={styles.answerList}>
          {draft.commitSha.trim() !== '' && (
            <div>
              <dt>Commit</dt>
              <dd className={styles.mono}>{draft.commitSha.trim()}</dd>
            </div>
          )}
          <div>
            <dt>{SECTION_LABEL.summary}</dt>
            <dd>{draft.summary}</dd>
          </div>
          <div>
            <dt>{SECTION_LABEL.impact}</dt>
            <dd>{draft.impact}</dd>
          </div>
          <div>
            <dt>{SECTION_LABEL.timeline}</dt>
            <dd>
              <ol className={styles.plainList}>
                {draft.timeline.map((entry, index) => (
                  <li key={index}>
                    <span className={styles.mono}>+{entry.minutesIn} min</span> {entry.description}
                  </li>
                ))}
              </ol>
            </dd>
          </div>
          <div>
            <dt>{SECTION_LABEL.contributingFactors}</dt>
            <dd>
              <ol className={styles.plainList}>
                {draft.contributingFactors.map((factor, index) => (
                  <li key={index}>{factor}</li>
                ))}
              </ol>
            </dd>
          </div>
          {draft.handoffNote.trim() !== '' && (
            <div>
              <dt>{SECTION_LABEL.handoffNote}</dt>
              <dd>{draft.handoffNote}</dd>
            </div>
          )}
        </dl>
        <CheckResults result={result} level={3} />
      </div>
    </details>
  )
}

function ActionItems({
  legend,
  hint,
  items,
  onToggle,
}: {
  readonly legend: string
  readonly hint: string
  readonly items: readonly {
    readonly index: number
    readonly description: string
    readonly done: boolean
  }[]
  readonly onToggle: (index: number, done: boolean) => void
}) {
  const id = useId()
  return (
    <fieldset className={styles.rows}>
      <legend className={styles.fieldLabel}>{legend}</legend>
      <p className={styles.hint}>{hint}</p>
      <ul className={styles.checkList}>
        {items.map((item) => (
          <li key={item.index} className={styles.checkItem}>
            <input
              id={`${id}-${item.index}`}
              type="checkbox"
              className={styles.checkbox}
              checked={item.done}
              onChange={(event) => onToggle(item.index, event.target.checked)}
            />
            <label htmlFor={`${id}-${item.index}`}>{item.description}</label>
          </li>
        ))}
      </ul>
    </fieldset>
  )
}

function RematchSummary({ record }: { readonly record: RematchRecord }) {
  return (
    <div className={styles.block}>
      <Heading level={3} size="sm">
        Your rematch comparison
      </Heading>
      <dl className={styles.answerList}>
        <div>
          <dt>Where the assistant was faster</dt>
          <dd>{record.comparison.whereAiWasFaster}</dd>
        </div>
        <div>
          <dt>Where the assistant was confidently wrong</dt>
          <dd>{record.comparison.whereAiWasWrong}</dd>
        </div>
      </dl>
      <p className={styles.hint}>
        Recorded {formatUtc(record.submittedAt)}. This is your own comparison with your own no-AI
        run. It is never ranked against anyone else.
      </p>
    </div>
  )
}

function RematchForm({
  debrief,
  exercise,
  incident,
  onChange,
  onSubmit,
  onDismissError,
}: {
  readonly debrief: Extract<DebriefState, { readonly stage: 'rematch' }>
  readonly exercise: ExerciseState
  readonly incident: RematchIncident
  readonly onChange: (comparison: RematchSubmission) => void
  readonly onSubmit: () => void
  readonly onDismissError: () => void
}) {
  const busy = debrief.submit.status === 'submitting'
  const attempt = selectDebriefAttempt(exercise)
  const bundle = selectRematchBundle(exercise, incident)
  const recordedMs =
    exercise.clockPreference === 'timed' && attempt?.state.status === 'graded'
      ? attempt.state.submittedAt - attempt.state.startedAt
      : null

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSubmit()
  }

  return (
    <div className={styles.stage}>
      <Heading level={3}>Rematch: the same incident, with your assistant</Heading>
      <p className={styles.notice}>
        You solved this outage without AI and your postmortem is in, so your assistant can come back
        on. Hand it the same incident, then compare its answer with what you did. The academy never
        calls an AI model: you run your own assistant, and what you record is compared only with
        your own run.
      </p>
      <dl className={styles.metaList}>
        <div className={styles.metaRow}>
          <dt>Your no-AI run</dt>
          <dd className={styles.mono}>{debrief.attemptId}</dd>
        </div>
        {recordedMs !== null && (
          <div className={styles.metaRow}>
            <dt>Your recorded time</dt>
            <dd className={styles.mono}>{formatElapsedMs(recordedMs)}</dd>
          </div>
        )}
      </dl>

      {bundle !== null && (
        <TextArea
          label="Incident evidence for your assistant"
          hint="Copy this into your assistant. It holds the alerts and the incident room as you met them, and leaves out your notes, your messages, your postmortem and anything that identifies you."
          value={bundle}
          readOnly
          tall
        />
      )}

      {debrief.error !== null && <ErrorBanner error={debrief.error} onDismiss={onDismissError} />}

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <TextArea
          label="Where the assistant was faster"
          hint="What it found or did sooner than you did, and what that saved."
          value={debrief.draft.whereAiWasFaster}
          disabled={busy}
          onChange={(whereAiWasFaster) => onChange({ ...debrief.draft, whereAiWasFaster })}
        />
        <TextArea
          label="Where the assistant was confidently wrong"
          hint="What it stated as fact that the evidence did not support, and how you could tell."
          value={debrief.draft.whereAiWasWrong}
          disabled={busy}
          onChange={(whereAiWasWrong) => onChange({ ...debrief.draft, whereAiWasWrong })}
        />
        <div className={styles.actions}>
          <Button type="submit" disabled={busy}>
            {busy ? 'Recording…' : 'Record comparison'}
          </Button>
        </div>
      </form>
    </div>
  )
}

function PreventionStatusView({ prevention }: { readonly prevention: PreventionStatus }) {
  const badge = PREVENTION_BADGE[prevention.status]
  switch (prevention.status) {
    case 'not_submitted':
      return (
        <div className={styles.block}>
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <p className={styles.notice}>
            No prevention commit has been submitted for this outage yet. Push the guardrail to your
            repository and check again.
          </p>
        </div>
      )
    case 'pending':
      return (
        <div className={styles.block}>
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <p className={styles.notice}>
            Commit <span className={styles.mono}>{shortSha(prevention.commitSha)}</span> was
            submitted {formatUtc(prevention.submittedAt)}. The outage has not been replayed against
            it yet.
          </p>
        </div>
      )
    case 'caught':
      return (
        <div className={styles.block}>
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <p className={styles.notice}>
            The outage was replayed against commit{' '}
            <span className={styles.mono}>{shortSha(prevention.commitSha)}</span> and what you built
            caught it. Verified {formatUtc(prevention.verifiedAt)}.
          </p>
        </div>
      )
    case 'missed':
      return (
        <div className={styles.block}>
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <p className={styles.notice}>
            The outage was replayed against commit{' '}
            <span className={styles.mono}>{shortSha(prevention.commitSha)}</span> and it got
            through. Verified {formatUtc(prevention.verifiedAt)}. Change the guardrail, push again
            and check again.
          </p>
        </div>
      )
    default:
      return assertNever(prevention)
  }
}

function PreventionPanel({
  check,
  onCheck,
  onDismissError,
}: {
  readonly check: PreventionCheck
  readonly onCheck: () => void
  readonly onDismissError: () => void
}) {
  const prevention = knownPrevention(check)
  const loading = check.status === 'loading'
  return (
    <div className={styles.stage}>
      <Heading level={3}>Prevention</Heading>
      <p className={styles.notice}>
        Closing this incident includes building the guardrail that keeps this kind of failure from
        coming back unnoticed. When you submit a commit, the outage is replayed against it.
      </p>
      {check.status === 'error' && <ErrorBanner error={check.error} onDismiss={onDismissError} />}
      <div role="status" aria-label="Prevention verification status">
        {prevention === null ? (
          <p className={styles.notice}>Not checked yet.</p>
        ) : (
          <PreventionStatusView prevention={prevention} />
        )}
      </div>
      <div className={styles.actions}>
        <Button variant="secondary" disabled={loading} onClick={onCheck}>
          {loading
            ? 'Checking…'
            : prevention === null
              ? 'Check prevention status'
              : 'Check prevention status again'}
        </Button>
      </div>
    </div>
  )
}

function currentStep(stage: DebriefStage, steps: readonly DebriefStep[]): DebriefStep | null {
  return stage === 'closed' ? null : (steps.find((step) => step === stage) ?? null)
}

export function DebriefPanel({
  exercise,
  actNumber,
  incident,
  onPostmortemChange,
  onSubmitPostmortem,
  onConfirmReview,
  onRematchChange,
  onSubmitRematch,
  onCheckPrevention,
  onToggleActionItem,
  onDismissError,
}: DebriefPanelProps) {
  const headingId = useId()
  const { debrief } = exercise
  const steps = debriefStepsForAct(actNumber)
  const current = currentStep(debrief.stage, steps)
  const badge = STAGE_BADGE[debrief.stage]
  const record = selectPostmortemRecord(debrief)
  const attempt = selectDebriefAttempt(exercise)
  const startedAt =
    attempt !== null && attempt.state.status !== 'not_started' ? attempt.state.startedAt : null

  const stageBody = () => {
    switch (debrief.stage) {
      case 'outage':
        return (
          <p className={styles.notice}>
            Pass the outage first. The debrief opens here afterwards, linked to the attempt you
            passed.
          </p>
        )
      case 'debrief':
        return (
          <PostmortemForm
            key={debrief.attemptId}
            debrief={debrief}
            actNumber={actNumber}
            startedAt={startedAt}
            onChange={onPostmortemChange}
            onSubmit={onSubmitPostmortem}
            onConfirm={onConfirmReview}
            onDismissError={onDismissError}
          />
        )
      case 'rematch':
        return (
          <RematchForm
            debrief={debrief}
            exercise={exercise}
            incident={incident}
            onChange={onRematchChange}
            onSubmit={onSubmitRematch}
            onDismissError={onDismissError}
          />
        )
      case 'prevention':
        return (
          <>
            <RematchSummary record={debrief.rematch} />
            <PreventionPanel
              check={debrief.check}
              onCheck={onCheckPrevention}
              onDismissError={onDismissError}
            />
          </>
        )
      case 'closed':
        return (
          <>
            {debrief.rematch !== null && <RematchSummary record={debrief.rematch} />}
            <p className={styles.notice}>
              This debrief is complete. Open action items come with you into the next module.
            </p>
          </>
        )
      default:
        return assertNever(debrief)
    }
  }

  return (
    <Card as="section" aria-labelledby={headingId}>
      <div className={styles.body}>
        <div className={styles.header}>
          <Heading level={2} id={headingId}>
            After the outage
          </Heading>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>

        <ol className={styles.steps} aria-label="Stages of this outage">
          {steps.map((step, index) => (
            <li
              key={step}
              className={step === current ? `${styles.step} ${styles.stepCurrent}` : styles.step}
              aria-current={step === current ? 'step' : undefined}
            >
              {index + 1}. {STEP_LABEL[step]}
            </li>
          ))}
        </ol>

        {record !== null && (
          <>
            <PostmortemSummary record={record} />
            {record.actionItems.length > 0 && (
              <ActionItems
                legend="Action items"
                hint="Tick an item when it is done. Items left open are shown again at the start of the next module."
                items={record.actionItems.map((item, index) => ({
                  index,
                  description: item.description,
                  done: item.status === 'done',
                }))}
                onToggle={onToggleActionItem}
              />
            )}
          </>
        )}

        {stageBody()}
      </div>
    </Card>
  )
}

export function HandoffCard({ from, handoff, onToggleActionItem }: HandoffCardProps) {
  const headingId = useId()
  return (
    <Card as="section" aria-labelledby={headingId}>
      <div className={styles.body}>
        <Heading level={2} id={headingId}>
          Carried over from {from}
        </Heading>
        {handoff.handoffNote !== '' && (
          <div className={styles.block}>
            <Heading level={3} size="sm">
              Your handoff note
            </Heading>
            <p className={styles.handoffNote}>{handoff.handoffNote}</p>
          </div>
        )}
        {handoff.openActionItems.length > 0 && (
          <ActionItems
            legend="Open action items from your postmortem"
            hint="Tick an item when it is done and it leaves this list."
            items={handoff.openActionItems.map((item) => ({ ...item, done: false }))}
            onToggle={onToggleActionItem}
          />
        )}
      </div>
    </Card>
  )
}
