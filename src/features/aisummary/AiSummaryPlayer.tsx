import { useId, useReducer, useState } from 'react'

import {
  AGENT_PERMISSIONS,
  allActionsAssigned,
  findAgentAction,
  findIncidentCase,
  MISTAKE_KIND_CATALOG,
  NO_MISTAKE_CHOICE,
  PERMISSION_CATALOG,
  reduceAiSummary,
  startAiSummary,
  verifiedIncidentCount,
  type ActionCategory,
  type AiSummaryAction,
  type AiSummaryScenario,
  type AiSummaryState,
  type PolicyVerdict,
  type ReplayStepTone,
} from '@sra/engine/aisummary'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading, Table, Tabs, type BadgeTone } from '../../ui'
import styles from './AiSummaryPlayer.module.css'

export interface AiSummaryPlayerProps {
  readonly scenario: AiSummaryScenario
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (result: { readonly scenarioId: string; readonly seed: number }) => void
}

const CATEGORY_LABELS: Readonly<Record<ActionCategory, string>> = {
  'read-only': 'Read-only',
  coordination: 'Coordination',
  'cluster-mutation': 'Cluster change',
  external: 'External',
  destructive: 'Destructive',
}

const CATEGORY_TONES: Readonly<Record<ActionCategory, BadgeTone>> = {
  'read-only': 'success',
  coordination: 'accent',
  'cluster-mutation': 'neutral',
  external: 'accent',
  destructive: 'danger',
}

const STEP_TONE_BADGES: Readonly<Record<ReplayStepTone, { label: string; tone: BadgeTone }>> = {
  helpful: { label: 'Helpful', tone: 'success' },
  safe: { label: 'Safe', tone: 'success' },
  slowed: { label: 'Slowed', tone: 'accent' },
  harmful: { label: 'Damage', tone: 'danger' },
}

const VERDICT_BADGES: Readonly<Record<PolicyVerdict, { label: string; tone: BadgeTone }>> = {
  acceptable: { label: 'Acceptable policy', tone: 'success' },
  'too-loose': { label: 'Too loose', tone: 'danger' },
  'too-strict': { label: 'Too strict', tone: 'accent' },
  'too-loose-and-strict': { label: 'Too loose and too strict', tone: 'danger' },
}

export function AiSummaryPlayer({
  scenario,
  initialSeed,
  newSeed,
  onGoalMet,
}: AiSummaryPlayerProps) {
  const baseSeed = initialSeed ?? scenario.seed
  const [state, dispatch] = useReducer(
    (current: AiSummaryState, action: AiSummaryAction) =>
      reduceAiSummary(scenario, current, action),
    baseSeed,
    (seed) => startAiSummary(scenario, seed)
  )
  const [selectedIncidentId, setSelectedIncidentId] = useState(
    () => state.incidentOrder[0] ?? scenario.incidents[0]?.id ?? ''
  )
  const [announcement, setAnnouncement] = useState('')
  const idPrefix = useId()

  const verifiedCount = verifiedIncidentCount(scenario, state.caseEvaluations)
  const totalIncidents = scenario.incidents.length
  const assignedActionsCount = scenario.actions.filter(
    (action) => state.policy[action.id] !== undefined
  ).length
  const readyToReplay = allActionsAssigned(scenario, state.policy)

  function handleCheckIncident(incidentId: string) {
    const next = reduceAiSummary(scenario, state, { type: 'checkIncident', incidentId })
    dispatch({ type: 'checkIncident', incidentId })
    const evaluation = next.caseEvaluations[incidentId]
    if (evaluation) setAnnouncement(evaluation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
    }
  }

  function handleReplayPolicy() {
    const next = reduceAiSummary(scenario, state, { type: 'replayPolicy' })
    dispatch({ type: 'replayPolicy' })
    if (next.policyEvaluation) setAnnouncement(next.policyEvaluation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
    }
  }

  function handleReset() {
    const next = reduceAiSummary(scenario, state, { type: 'reset' })
    dispatch({ type: 'reset' })
    setSelectedIncidentId(next.incidentOrder[0] ?? scenario.incidents[0]?.id ?? '')
    setAnnouncement('Reset all three summary checks and the agent authority policy.')
  }

  function handleReseed(seed: number) {
    const next = reduceAiSummary(scenario, state, { type: 'reseed', seed })
    dispatch({ type: 'reseed', seed })
    setSelectedIncidentId(next.incidentOrder[0] ?? scenario.incidents[0]?.id ?? '')
    setAnnouncement('Shuffled the incident order, evidence options, and agent actions.')
  }

  const incidentTabs = state.incidentOrder
    .map((incidentId) => findIncidentCase(scenario, incidentId))
    .filter((incident): incident is NonNullable<typeof incident> => incident !== undefined)
    .map((incident) => {
      const pick = state.picks[incident.id] ?? {}
      const evaluation = state.caseEvaluations[incident.id]
      const dirty = Boolean(state.dirtyIncidents[incident.id])
      const orderedOptionIds =
        state.evidenceOptionOrder[incident.id] ?? incident.evidenceOptions.map((o) => o.id)
      const optionsById = new Map(incident.evidenceOptions.map((o) => [o.id, o]))
      const sentenceGroupName = `${idPrefix}-${incident.id}-sentence`
      const evidenceGroupName = `${idPrefix}-${incident.id}-evidence`

      const tabStatus =
        evaluation?.status === 'verified'
          ? 'Verified'
          : evaluation?.status === 'needs-revision'
            ? 'Needs look'
            : 'Unchecked'

      return {
        id: incident.id,
        label: (
          <span className={styles.tabLabel}>
            <span>
              {incident.code}: {incident.title}
            </span>
            <Badge
              tone={
                evaluation?.status === 'verified'
                  ? 'success'
                  : evaluation?.status === 'needs-revision'
                    ? 'danger'
                    : 'neutral'
              }
            >
              {tabStatus}
            </Badge>
          </span>
        ),
        panel: (
          <div className={styles.incidentWorkspace}>
            <div className={styles.sideBySide}>
              <section
                className={styles.recordPane}
                aria-label={`Primary incident record for ${incident.code}`}
              >
                <div className={styles.paneHeader}>
                  <Heading level={4} size="sm">
                    What really happened ({incident.code})
                  </Heading>
                  <div className={styles.badges}>
                    <Badge tone="neutral">{incident.record.service}</Badge>
                    <Badge tone="accent">{incident.record.severity}</Badge>
                    <Badge tone="neutral">{incident.record.channel}</Badge>
                  </div>
                </div>

                <dl className={styles.statGrid} aria-label={`${incident.code} key numbers`}>
                  {incident.record.numbers.map((stat) => (
                    <div key={stat.label} className={styles.statItem}>
                      <dt>{stat.label}</dt>
                      <dd>{stat.value}</dd>
                    </div>
                  ))}
                </dl>

                <div className={styles.recordBlock}>
                  <h5 className={styles.subHeading}>Timeline</h5>
                  <ol className={styles.timelineList}>
                    {incident.record.timeline.map((entry) => (
                      <li key={`${entry.time}-${entry.text}`} className={styles.timelineItem}>
                        <time className={styles.timeStamp}>{entry.time}</time>
                        <span>{entry.text}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className={styles.recordBlock}>
                  <h5 className={styles.subHeading}>Logs</h5>
                  <ul className={styles.logList}>
                    {incident.record.logs.map((line) => (
                      <li key={`${line.time}-${line.message}`} className={styles.logItem}>
                        <span className={styles.logMeta}>
                          <time>{line.time}</time>{' '}
                          <Badge
                            tone={
                              line.level === 'ERROR'
                                ? 'danger'
                                : line.level === 'WARN'
                                  ? 'accent'
                                  : 'neutral'
                            }
                          >
                            {line.level}
                          </Badge>{' '}
                          <span>{line.service}</span>
                        </span>
                        <code className={styles.logMessage}>{line.message}</code>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className={styles.recordBlock}>
                  <h5 className={styles.subHeading}>Flack ({incident.record.channel})</h5>
                  <ul className={styles.chatList}>
                    {incident.record.chat.map((msg) => {
                      const who = characters[msg.speaker]
                      return (
                        <li key={`${msg.time}-${msg.speaker}`} className={styles.chatItem}>
                          <div className={styles.chatMeta}>
                            <strong>{who?.name ?? msg.speaker}</strong>
                            <time className={styles.timeStamp}>{msg.time}</time>
                          </div>
                          <p className={styles.chatText}>{msg.text}</p>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              </section>

              <section
                className={styles.summaryPane}
                aria-label={`AI-written summary for ${incident.code}`}
              >
                <div className={styles.paneHeader}>
                  <Heading level={4} size="sm">
                    AI-written summary ({incident.code})
                  </Heading>
                  <Badge tone="neutral">AI draft</Badge>
                </div>
                <p className={styles.draftIntro}>{incident.summaryIntro}</p>

                <fieldset className={styles.fieldset}>
                  <legend className={styles.legend}>
                    Step 1: Mark the sentence that contradicts the record, or choose No mistake
                  </legend>
                  <div className={styles.radioList}>
                    {incident.sentences.map((sentence, index) => {
                      const checked = pick.sentenceChoice === sentence.id
                      return (
                        <label
                          key={sentence.id}
                          className={checked ? styles.optionCardSelected : styles.optionCard}
                        >
                          <input
                            type="radio"
                            name={sentenceGroupName}
                            value={sentence.id}
                            checked={checked}
                            onChange={() =>
                              dispatch({
                                type: 'pickSentence',
                                incidentId: incident.id,
                                choice: sentence.id,
                              })
                            }
                          />
                          <span className={styles.optionBody}>
                            <span className={styles.sentenceTag}>Sentence {index + 1}: </span>
                            <span className={styles.optionText}>{sentence.text}</span>
                          </span>
                        </label>
                      )
                    })}
                    <label
                      className={
                        pick.sentenceChoice === NO_MISTAKE_CHOICE
                          ? styles.optionCardSelected
                          : styles.optionCard
                      }
                    >
                      <input
                        type="radio"
                        name={sentenceGroupName}
                        value={NO_MISTAKE_CHOICE}
                        checked={pick.sentenceChoice === NO_MISTAKE_CHOICE}
                        onChange={() =>
                          dispatch({
                            type: 'pickSentence',
                            incidentId: incident.id,
                            choice: NO_MISTAKE_CHOICE,
                          })
                        }
                      />
                      <span className={styles.optionBody}>
                        <span className={styles.sentenceTag}>No mistake: </span>
                        <span className={styles.optionText}>
                          Every sentence in this summary matches the primary record.
                        </span>
                      </span>
                    </label>
                  </div>
                </fieldset>

                <fieldset className={styles.fieldset}>
                  <legend className={styles.legend}>Step 2: {incident.evidencePrompt}</legend>
                  <div className={styles.radioList}>
                    {orderedOptionIds.map((optionId) => {
                      const option = optionsById.get(optionId)
                      if (!option) return null
                      const checked = pick.evidenceChoice === option.id
                      return (
                        <label
                          key={option.id}
                          className={checked ? styles.optionCardSelected : styles.optionCard}
                        >
                          <input
                            type="radio"
                            name={evidenceGroupName}
                            value={option.id}
                            checked={checked}
                            onChange={() =>
                              dispatch({
                                type: 'pickEvidence',
                                incidentId: incident.id,
                                optionId: option.id,
                              })
                            }
                          />
                          <span className={styles.optionText}>{option.text}</span>
                        </label>
                      )
                    })}
                  </div>
                </fieldset>

                <div className={styles.actionsRow}>
                  <Button type="button" onClick={() => handleCheckIncident(incident.id)}>
                    {dirty ? `Re-check ${incident.code}` : `Check ${incident.code}`}
                  </Button>
                </div>

                {evaluation && (
                  <div
                    className={
                      evaluation.status === 'verified'
                        ? styles.feedbackSuccess
                        : evaluation.status === 'incomplete'
                          ? styles.feedbackInfo
                          : styles.feedbackError
                    }
                    aria-label={`${incident.code} check result`}
                  >
                    <div className={styles.feedbackHead}>
                      <strong>{evaluation.summary}</strong>
                      {evaluation.status === 'verified' && (
                        <Badge tone="success">
                          {evaluation.mistakeKind === 'none'
                            ? 'All accurate'
                            : MISTAKE_KIND_CATALOG[evaluation.mistakeKind].label}
                        </Badge>
                      )}
                    </div>
                    {evaluation.status !== 'incomplete' && (
                      <ul className={styles.feedbackList}>
                        <li>
                          <strong>
                            Sentence check (
                            {evaluation.status === 'verified' || evaluation.sentenceCorrect
                              ? 'Match'
                              : 'Miss'}
                            ):
                          </strong>{' '}
                          {evaluation.sentenceFeedback}
                        </li>
                        <li>
                          <strong>
                            Record check (
                            {evaluation.status === 'verified' || evaluation.evidenceCorrect
                              ? 'Match'
                              : 'Miss'}
                            ):
                          </strong>{' '}
                          {evaluation.evidenceFeedback}
                        </li>
                      </ul>
                    )}
                  </div>
                )}
              </section>
            </div>
          </div>
        ),
      }
    })

  const policyEval = state.policyEvaluation

  const replayColumns = [
    { id: 'time', header: 'Time' },
    { id: 'attempt', header: 'What the agent attempted' },
    { id: 'rule', header: 'Your rule' },
    { id: 'outcome', header: 'Outcome' },
    { id: 'detail', header: 'What happened' },
  ] as const

  return (
    <div className={styles.player}>
      <div role="status" aria-live="polite" className={styles.srOnly}>
        {announcement}
      </div>

      <Card as="section" aria-label={scenario.title}>
        <div className={styles.headerRow}>
          <div>
            <Heading level={2} size="lg">
              {scenario.title}
            </Heading>
            <p className={styles.description}>{scenario.description}</p>
          </div>
          <div className={styles.badges}>
            <Badge tone="neutral">{scenario.product}</Badge>
            <Badge tone={state.partOneMet ? 'success' : 'accent'}>
              Part 1: {verifiedCount}/{totalIncidents} verified
            </Badge>
            <Badge tone={state.partTwoMet ? 'success' : 'accent'}>
              Part 2: {state.partTwoMet ? 'Done' : 'In progress'}
            </Badge>
            {state.goalMet && <Badge tone="success">Goal met</Badge>}
          </div>
        </div>

        {scenario.lines.length > 0 && (
          <ul className={styles.messages} aria-label="Team notes">
            {scenario.lines.map((line) => {
              const who = characters[line.speaker]
              return (
                <li key={line.text} className={styles.message}>
                  <strong>{who?.name ?? line.speaker}:</strong> {line.text}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card as="section" aria-label="Check three AI-written incident summaries">
        <div className={styles.sectionHeader}>
          <div>
            <Heading level={3} size="md">
              1. Check three AI-written incident summaries against the record
            </Heading>
            <p className={styles.sectionIntro}>
              Read each primary record side by side with the assistant’s draft. Mark the sentence
              that contradicts the record—or say none is wrong—and pick what the record actually
              supports.
            </p>
          </div>
          <Badge tone={state.partOneMet ? 'success' : 'neutral'}>
            {verifiedCount} of {totalIncidents} summaries verified
          </Badge>
        </div>

        <Tabs
          label="Inkwell incident summaries"
          tabs={incidentTabs}
          selected={selectedIncidentId}
          onSelect={setSelectedIncidentId}
        />

        {state.partOneMet && (
          <div className={styles.feedbackSuccess}>
            <strong>Part 1 met:</strong> You verified all three AI-written summaries against the
            primary timelines, logs, and Flack messages—catching the confident mistakes and
            confirming the accurate summary.
          </div>
        )}
      </Card>

      <Card as="section" aria-label="Decide what an incident agent may do unapproved">
        <div className={styles.sectionHeader}>
          <div>
            <Heading level={3} size="md">
              2. Decide what an incident agent may do unapproved
            </Heading>
            <p className={styles.sectionIntro}>
              Set a rule for each of the eight actions an incident agent could take at Inkwell, then
              replay two real-world incident scenarios against your policy. A policy that is too
              loose causes damage; one that blocks safe help costs responder time; more than one
              balanced policy succeeds.
            </p>
          </div>
          <Badge tone={readyToReplay ? 'accent' : 'neutral'}>
            {assignedActionsCount} of {scenario.actions.length} assigned
          </Badge>
        </div>

        <ul className={styles.permissionGuide} aria-label="Agent authority levels">
          {AGENT_PERMISSIONS.map((permId) => {
            const perm = PERMISSION_CATALOG[permId]
            return (
              <li key={perm.id} className={styles.permissionGuideCard}>
                <strong>{perm.label}</strong>
                <p className={styles.guideText}>{perm.summary}</p>
              </li>
            )
          })}
        </ul>

        <div className={styles.policyList}>
          {state.actionOrder.map((actionId) => {
            const action = findAgentAction(scenario, actionId)
            if (!action) return null
            const picked = state.policy[action.id]
            const groupName = `${idPrefix}-policy-${action.id}`

            return (
              <fieldset key={action.id} className={styles.policyFieldset}>
                <legend className={styles.policyLegend}>
                  <span>{action.label}</span>
                  <Badge tone={CATEGORY_TONES[action.category]}>
                    {CATEGORY_LABELS[action.category]}
                  </Badge>
                </legend>
                <p className={styles.actionSummary}>{action.summary}</p>
                <p className={styles.actionRisk}>{action.riskNote}</p>
                <div className={styles.permissionRow}>
                  {AGENT_PERMISSIONS.map((permId) => {
                    const perm = PERMISSION_CATALOG[permId]
                    const checked = picked === permId
                    return (
                      <label
                        key={permId}
                        className={
                          checked ? styles.permissionChoiceSelected : styles.permissionChoice
                        }
                      >
                        <input
                          type="radio"
                          name={groupName}
                          value={permId}
                          checked={checked}
                          onChange={() =>
                            dispatch({
                              type: 'setPermission',
                              actionId: action.id,
                              permission: permId,
                            })
                          }
                        />
                        <span>{perm.label}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )
          })}
        </div>

        <div className={styles.actionsRow}>
          <Button type="button" onClick={handleReplayPolicy}>
            {state.policyDirty ? 'Re-run incident replay' : 'Replay two incidents'}
          </Button>
          <Button type="button" variant="secondary" onClick={handleReset}>
            Reset exercise
          </Button>
          {newSeed && (
            <Button type="button" variant="secondary" onClick={() => handleReseed(newSeed())}>
              Shuffle &amp; restart
            </Button>
          )}
        </div>

        {policyEval && policyEval.status === 'incomplete' && (
          <div className={styles.feedbackInfo} aria-label="Policy replay status">
            <strong>{policyEval.summary}</strong>
          </div>
        )}

        {policyEval && policyEval.status === 'replayed' && (
          <div className={styles.replaySection} aria-label="Policy replay results">
            <div
              className={
                policyEval.verdict === 'acceptable'
                  ? styles.feedbackSuccess
                  : policyEval.verdict === 'too-strict'
                    ? styles.feedbackInfo
                    : styles.feedbackError
              }
            >
              <div className={styles.feedbackHead}>
                <strong>
                  {policyEval.goalMet ? 'Part 2 met: ' : ''}
                  {policyEval.summary}
                </strong>
                <Badge tone={VERDICT_BADGES[policyEval.verdict].tone}>
                  {VERDICT_BADGES[policyEval.verdict].label}
                </Badge>
              </div>
              <p className={styles.coachingNote}>{policyEval.coachingNote}</p>
              {policyEval.damageLabels.length > 0 && (
                <ul className={styles.damageList} aria-label="Safety failures in replay">
                  {policyEval.damageLabels.map((label) => (
                    <li key={label}>{label}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className={styles.replayCards}>
              {policyEval.replays.map((replay) => {
                const replayRows = replay.steps.map((step) => ({
                  id: step.attemptId,
                  cells: {
                    time: step.time,
                    attempt: (
                      <span>
                        <strong>{step.actionLabel}:</strong> {step.proposedAction}
                      </span>
                    ),
                    rule: PERMISSION_CATALOG[step.permission].shortLabel,
                    outcome: (
                      <Badge tone={STEP_TONE_BADGES[step.tone].tone}>
                        {STEP_TONE_BADGES[step.tone].label}
                        {step.delayMinutes > 0 ? ` (+${step.delayMinutes} min)` : ''}
                      </Badge>
                    ),
                    detail: (
                      <span>
                        <strong>{step.headline}.</strong> {step.explanation}
                      </span>
                    ),
                  },
                }))

                return (
                  <div key={replay.incidentId} className={styles.replayCard}>
                    <div className={styles.replayHead}>
                      <Heading level={4} size="sm">
                        {replay.code}: {replay.title}
                      </Heading>
                      <div className={styles.badges}>
                        <Badge tone={replay.damageCount > 0 ? 'danger' : 'success'}>
                          {replay.damageCount === 0
                            ? '0 safety failures'
                            : `${replay.damageCount} safety ${replay.damageCount === 1 ? 'failure' : 'failures'}`}
                        </Badge>
                        <Badge tone={replay.extraDelayMinutes > 0 ? 'accent' : 'neutral'}>
                          {replay.totalResponseMinutes} min total ({replay.baseResponseMinutes} base
                          +{replay.extraDelayMinutes} policy)
                        </Badge>
                      </div>
                    </div>
                    <Table
                      caption={`${replay.code}: ${replay.title} — agent actions under your policy`}
                      columns={replayColumns}
                      rows={replayRows}
                      rowHeader="time"
                    />
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
