import { useId, useReducer, useState } from 'react'

import {
  allRequestsPicked,
  FINDING_RATINGS,
  LAUNCH_DECISION_CATALOG,
  LAUNCH_DECISIONS,
  reduceWiderJob,
  SRE_ENGAGEMENT_MODEL_CATALOG,
  SRE_ENGAGEMENT_MODELS,
  startWiderJob,
  widerJobCapacityUsed,
  type FindingRating,
  type ReadinessItemFeedbackStatus,
  type WiderJobAction,
  type WiderJobScenario,
  type WiderJobState,
} from '@sra/engine/engagement'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading, Table } from '../../ui'
import baseStyles from './EngagementPlayer.module.css'
import styles from './WiderJobPlayer.module.css'

export interface WiderJobPlayerProps {
  readonly scenario: WiderJobScenario
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (result: { readonly scenarioId: string; readonly seed: number }) => void
}

const RATING_LABELS: Readonly<Record<FindingRating, string>> = {
  ok: 'No finding (looks good)',
  'follow-up': 'Non-blocking finding (follow-up)',
  blocker: 'Launch-blocking finding',
}

function feedbackBadge(status: ReadinessItemFeedbackStatus): {
  readonly tone: 'success' | 'accent' | 'danger' | 'neutral'
  readonly label: string
} {
  switch (status) {
    case 'blocker-caught':
      return { tone: 'success', label: 'Blocker caught' }
    case 'blocker-missed':
      return { tone: 'danger', label: 'Missed blocker' }
    case 'followup-caught':
      return { tone: 'success', label: 'Follow-up noted' }
    case 'followup-missed':
      return { tone: 'accent', label: 'Missed follow-up' }
    case 'overblocked':
      return { tone: 'danger', label: 'Over-blocked' }
    case 'healthy-ok':
      return { tone: 'neutral', label: 'Verified healthy' }
    case 'healthy-flagged-followup':
      return { tone: 'accent', label: 'Healthy area' }
    default:
      return status satisfies never
  }
}

export function WiderJobPlayer({ scenario, initialSeed, newSeed, onGoalMet }: WiderJobPlayerProps) {
  const baseSeed = initialSeed ?? scenario.seed
  const [state, dispatch] = useReducer(
    (current: WiderJobState, action: WiderJobAction) => reduceWiderJob(scenario, current, action),
    baseSeed,
    (seed) => startWiderJob(scenario, seed)
  )
  const [announcement, setAnnouncement] = useState('')
  const groupPrefix = useId()

  const capacityUsed = widerJobCapacityUsed(scenario, state.modelPicks)
  const overCapacity = capacityUsed > scenario.sreCapacityUnits
  const readyToSimulateEngagement = allRequestsPicked(scenario, state.modelPicks)
  const pickedRequestsCount = scenario.requests.filter(
    (request) => state.modelPicks[request.id] !== undefined
  ).length

  const blockersMarkedCount = scenario.dossier.items.filter(
    (item) => state.findingRatings[item.id] === 'blocker'
  ).length
  const followUpsMarkedCount = scenario.dossier.items.filter(
    (item) => state.findingRatings[item.id] === 'follow-up'
  ).length

  const feedbackByItemId = new Map(
    (state.reviewEvaluation?.itemFeedback ?? []).map((item) => [item.itemId, item])
  )

  function handleRunEngagement() {
    const next = reduceWiderJob(scenario, state, { type: 'runEngagement' })
    dispatch({ type: 'runEngagement' })
    if (next.engagementEvaluation) setAnnouncement(next.engagementEvaluation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
    }
  }

  function handleRunReview() {
    const next = reduceWiderJob(scenario, state, { type: 'runReview' })
    dispatch({ type: 'runReview' })
    if (next.reviewEvaluation) setAnnouncement(next.reviewEvaluation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
    }
  }

  function handleReset() {
    dispatch({ type: 'reset' })
    setAnnouncement('Reset SRE engagement decisions and readiness review ratings.')
  }

  function handleReseed(seed: number) {
    dispatch({ type: 'reseed', seed })
    setAnnouncement('Re-seeded the two-quarter outcomes and launch simulation.')
  }

  const engEval = state.engagementEvaluation
  const reviewEval = state.reviewEvaluation

  const sreHealthColumns = [
    { id: 'metric', header: 'SRE team health metric' },
    { id: 'value', header: 'Q1–Q2 outcome' },
    { id: 'target', header: 'Sustainable bar' },
    { id: 'status', header: 'Health' },
  ] as const

  const sreHealthRows =
    engEval && engEval.status === 'simulated'
      ? [
          {
            id: 'capacity',
            cells: {
              metric: 'SRE capacity committed',
              value: `${engEval.sreHealth.capacityUsed} of ${engEval.sreHealth.capacityLimit} units`,
              target: `≤ ${engEval.sreHealth.capacityLimit} units`,
              status: (
                <Badge tone={engEval.sreHealth.overBy > 0 ? 'danger' : 'success'}>
                  {engEval.sreHealth.overBy > 0
                    ? `Over by ${engEval.sreHealth.overBy}`
                    : 'Within limit'}
                </Badge>
              ),
            },
          },
          {
            id: 'sre-toil',
            cells: {
              metric: 'SRE team toil share',
              value: `${engEval.sreHealth.sreToilPercent}%`,
              target: `≤ ${engEval.sreHealth.sreToilCeilingPercent}% ceiling`,
              status: (
                <Badge
                  tone={
                    engEval.sreHealth.sreToilPercent > engEval.sreHealth.sreToilCeilingPercent
                      ? 'danger'
                      : 'success'
                  }
                >
                  {engEval.sreHealth.sreToilPercent > engEval.sreHealth.sreToilCeilingPercent
                    ? 'Over ceiling'
                    : 'Healthy'}
                </Badge>
              ),
            },
          },
          {
            id: 'sre-pages',
            cells: {
              metric: 'SRE pages per engineer / shift',
              value: `${engEval.sreHealth.srePagesPerEngineer} pages / shift`,
              target: '≤ 2.5 pages / shift',
              status: (
                <Badge tone={engEval.sreHealth.srePagesPerEngineer > 2.5 ? 'danger' : 'success'}>
                  {engEval.sreHealth.srePagesPerEngineer > 2.5 ? 'Overloaded' : 'Sustainable'}
                </Badge>
              ),
            },
          },
          {
            id: 'sre-project',
            cells: {
              metric: 'SRE engineering & automation time',
              value: `${engEval.sreHealth.sreProjectTimePercent}%`,
              target: '≥ 50%',
              status: (
                <Badge tone={engEval.sreHealth.sreProjectTimePercent < 50 ? 'danger' : 'success'}>
                  {engEval.sreHealth.sreProjectTimePercent < 50 ? 'Squeezed' : 'Protected'}
                </Badge>
              ),
            },
          },
          {
            id: 'attrition',
            cells: {
              metric: 'Burnout & attrition risk',
              value:
                engEval.sreHealth.attritionRisk === 'high'
                  ? 'High (transfer requests)'
                  : engEval.sreHealth.attritionRisk === 'elevated'
                    ? 'Elevated'
                    : 'Low',
              target: 'Low',
              status: (
                <Badge
                  tone={
                    engEval.sreHealth.attritionRisk === 'high'
                      ? 'danger'
                      : engEval.sreHealth.attritionRisk === 'elevated'
                        ? 'accent'
                        : 'success'
                  }
                >
                  {engEval.sreHealth.status === 'burned-out'
                    ? 'Burned out'
                    : engEval.sreHealth.status === 'strained'
                      ? 'Strained'
                      : 'Healthy'}
                </Badge>
              ),
            },
          },
        ]
      : []

  return (
    <div className={baseStyles.player}>
      <div role="status" aria-live="polite" className={baseStyles.srOnly}>
        {announcement}
      </div>

      <Card as="section" aria-label={scenario.title}>
        <div className={baseStyles.headerRow}>
          <div>
            <Heading level={2} size="lg">
              {scenario.title}
            </Heading>
            <p className={baseStyles.description}>{scenario.description}</p>
          </div>
          <div className={baseStyles.badges}>
            <Badge tone="neutral">{scenario.product}</Badge>
            <Badge tone={state.partOneMet ? 'success' : 'accent'}>
              Part 1 (Engagement): {state.partOneMet ? 'Done' : 'In progress'}
            </Badge>
            <Badge tone={state.partTwoMet ? 'success' : 'accent'}>
              Part 2 (PRR): {state.partTwoMet ? 'Done' : 'In progress'}
            </Badge>
            {state.goalMet && <Badge tone="success">Goal met</Badge>}
          </div>
        </div>

        {scenario.lines.length > 0 && (
          <ul className={baseStyles.messages} aria-label="SRE leadership notes">
            {scenario.lines.map((line) => {
              const who = characters[line.speaker]
              return (
                <li key={line.text} className={baseStyles.message}>
                  <strong>{who?.name ?? line.speaker}:</strong> {line.text}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card as="section" aria-label="SRE lead engagement decisions and team health">
        <Heading level={3} size="md">
          1. Decide where SRE support goes — and protect team health
        </Heading>
        <p className={baseStyles.sectionIntro}>{scenario.sreCapacityNote}</p>

        <ul className={baseStyles.modelGuide} aria-label="SRE engagement choices">
          {SRE_ENGAGEMENT_MODELS.map((modelId) => {
            const model = SRE_ENGAGEMENT_MODEL_CATALOG[modelId]
            return (
              <li key={model.id} className={baseStyles.modelGuideCard}>
                <div className={baseStyles.modelGuideHead}>
                  <strong>{model.label}</strong>
                  <Badge tone={model.capacityCost === 0 ? 'neutral' : 'accent'}>
                    {model.capacityCost} {model.capacityCost === 1 ? 'unit' : 'units'}
                  </Badge>
                </div>
                <p className={baseStyles.modelGuideText}>{model.summary}</p>
              </li>
            )
          })}
        </ul>

        <div
          className={overCapacity ? baseStyles.capacityBannerOver : baseStyles.capacityBanner}
          aria-label="SRE capacity commitment"
        >
          <div>
            <strong>SRE capacity committed:</strong> {capacityUsed} of {scenario.sreCapacityUnits}{' '}
            sustainable units
          </div>
          <Badge tone={overCapacity ? 'danger' : capacityUsed > 0 ? 'success' : 'neutral'}>
            {overCapacity
              ? `Over-committed by ${capacityUsed - scenario.sreCapacityUnits} ${capacityUsed - scenario.sreCapacityUnits === 1 ? 'unit' : 'units'} (will burn out SRE)`
              : `${scenario.sreCapacityUnits - capacityUsed} ${scenario.sreCapacityUnits - capacityUsed === 1 ? 'unit' : 'units'} remaining`}
          </Badge>
        </div>

        <div className={baseStyles.teamList}>
          {scenario.requests.map((request) => {
            const pickedModel = state.modelPicks[request.id]
            const radioName = `${groupPrefix}-req-${request.id}`
            const { diagnostics } = request

            return (
              <fieldset key={request.id} className={baseStyles.fieldset}>
                <legend className={baseStyles.legend}>{request.name}</legend>
                <div className={styles.requestHead}>
                  <p className={baseStyles.teamService}>{request.service}</p>
                  {diagnostics.currentlyPagedBySre && (
                    <Badge tone="danger">Currently on SRE pager</Badge>
                  )}
                </div>
                <p className={baseStyles.teamRequest}>
                  <strong>Incoming request:</strong> {request.request}
                </p>

                <dl className={baseStyles.factsGrid}>
                  <div className={baseStyles.factCard}>
                    <dt>SLOs defined</dt>
                    <dd>
                      {diagnostics.sloStatus === 'defined'
                        ? 'Yes'
                        : diagnostics.sloStatus === 'partial'
                          ? 'Partial'
                          : 'No SLOs'}
                    </dd>
                  </div>
                  <div className={baseStyles.factCard}>
                    <dt>Toil measured</dt>
                    <dd>
                      {diagnostics.toilMeasured && diagnostics.toilPercent !== null
                        ? `Yes (${diagnostics.toilPercent}%)`
                        : 'No (unmeasured)'}
                    </dd>
                  </div>
                  <div className={baseStyles.factCard}>
                    <dt>Pager load / engineer</dt>
                    <dd>
                      {diagnostics.pagesPerEngineerPerShift} pages/shift (
                      {diagnostics.outOfHoursPercent}% OOH · {diagnostics.rotationSize}-person
                      rotation)
                    </dd>
                  </div>
                  <div className={baseStyles.factCard}>
                    <dt>Can take pager back</dt>
                    <dd>{diagnostics.handBackReady ? 'Yes' : 'Not yet'}</dd>
                  </div>
                </dl>

                <p className={baseStyles.toilDetail}>
                  <strong>SLO &amp; toil notes:</strong> {diagnostics.sloDetail}{' '}
                  {diagnostics.toilDetail}
                </p>
                <p className={baseStyles.toilDetail}>
                  <strong>On-call ownership:</strong> {diagnostics.handBackDetail}
                </p>

                <div className={baseStyles.radioGrid}>
                  {SRE_ENGAGEMENT_MODELS.map((modelId) => {
                    const model = SRE_ENGAGEMENT_MODEL_CATALOG[modelId]
                    const checked = pickedModel === modelId
                    return (
                      <label
                        key={model.id}
                        className={checked ? baseStyles.optionCardSelected : baseStyles.optionCard}
                      >
                        <input
                          type="radio"
                          name={radioName}
                          value={model.id}
                          checked={checked}
                          onChange={() =>
                            dispatch({ type: 'pickModel', teamId: request.id, model: model.id })
                          }
                        />
                        <span className={baseStyles.optionBody}>
                          <span className={baseStyles.optionTitle}>{model.shortLabel}</span>{' '}
                          <span className={baseStyles.optionSummary}>{model.bestFor}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )
          })}
        </div>

        <div className={baseStyles.actionRow}>
          <Button
            variant="primary"
            disabled={!readyToSimulateEngagement}
            onClick={handleRunEngagement}
          >
            Play next two quarters
          </Button>
          <span className={baseStyles.counter}>
            {pickedRequestsCount} of {scenario.requests.length} requests decided · {capacityUsed} of{' '}
            {scenario.sreCapacityUnits} SRE units
          </span>
        </div>

        {state.engagementDirty && (
          <p className={baseStyles.note}>
            You updated an engagement choice — click Play next two quarters to replay Q1 and Q2.
          </p>
        )}

        <div role="status" className={baseStyles.feedbackRegion}>
          {engEval && engEval.status === 'simulated' && (
            <>
              <div className={engEval.goalMet ? baseStyles.feedbackGood : baseStyles.feedbackMiss}>
                <div className={baseStyles.feedbackHeading}>
                  <Badge
                    tone={
                      engEval.sreHealth.status === 'healthy' && engEval.goalMet
                        ? 'success'
                        : 'danger'
                    }
                  >
                    {engEval.sreHealth.status === 'burned-out'
                      ? 'SRE team burned out'
                      : engEval.sreHealth.status === 'strained'
                        ? 'SRE team strained'
                        : engEval.goalMet
                          ? 'Part 1 met'
                          : 'Revisit team fit'}
                  </Badge>
                  <strong>{engEval.sreHealth.headline}</strong>
                </div>
                <p className={baseStyles.feedbackText}>{engEval.summary}</p>
                <ol className={baseStyles.quarterList}>
                  <li>
                    <strong>{engEval.sreHealth.q1.label}:</strong> {engEval.sreHealth.q1.detail}
                  </li>
                  <li>
                    <strong>{engEval.sreHealth.q2.label}:</strong> {engEval.sreHealth.q2.detail}
                  </li>
                </ol>
              </div>

              <Table
                caption="SRE team health across Q1 and Q2"
                columns={sreHealthColumns}
                rows={sreHealthRows}
                rowHeader="metric"
              />

              <ul className={baseStyles.resultList} aria-label="Two-quarter service outcomes">
                {engEval.results.map((result) => {
                  const good = result.fit === 'best' && engEval.sreHealth.overBy === 0
                  const fitLabel =
                    result.fit === 'best'
                      ? 'Best fit'
                      : result.fit === 'tempting-misfit'
                        ? 'Tempting misfit'
                        : 'Misfit'
                  return (
                    <li
                      key={result.teamId}
                      className={good ? baseStyles.feedbackGood : baseStyles.feedbackMiss}
                    >
                      <div className={baseStyles.feedbackHeading}>
                        <strong>
                          {result.teamName} — {SRE_ENGAGEMENT_MODEL_CATALOG[result.model].label}
                        </strong>
                        <Badge tone={result.fit === 'best' ? 'success' : 'danger'}>
                          {fitLabel}
                        </Badge>
                        <Badge tone="neutral">
                          End of Q2: {result.endPagesPerEngineer} pages/shift
                        </Badge>
                        <Badge tone="neutral">Toil: {result.endToilPercent}%</Badge>
                      </div>
                      <p className={baseStyles.feedbackText}>
                        <strong>{result.headline}.</strong> {result.explanation}
                      </p>
                      <ol className={baseStyles.quarterList}>
                        <li>
                          <strong>{result.q1.label}:</strong> {result.q1.detail}
                        </li>
                        <li>
                          <strong>{result.q2.label}:</strong> {result.q2.detail}
                        </li>
                      </ol>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </Card>

      <Card as="section" aria-label="Production readiness review for Inkwell Gradebook Sync">
        <Heading level={3} size="md">
          2. Run a production readiness review: {scenario.dossier.serviceName}
        </Heading>
        <p className={baseStyles.sectionIntro}>{scenario.dossier.summary}</p>

        <dl className={styles.dossierMeta}>
          <div className={baseStyles.factCard}>
            <dt>Service</dt>
            <dd>{scenario.dossier.serviceName}</dd>
          </div>
          <div className={baseStyles.factCard}>
            <dt>Owner team</dt>
            <dd>{scenario.dossier.ownerTeam}</dd>
          </div>
          <div className={baseStyles.factCard}>
            <dt>Target launch</dt>
            <dd>{scenario.dossier.targetLaunch}</dd>
          </div>
        </dl>

        <div className={styles.sectionList}>
          {scenario.dossier.sections.map((section) => {
            const sectionItems = scenario.dossier.items.filter(
              (item) => item.sectionId === section.id
            )
            return (
              <div key={section.id} className={styles.dossierSection}>
                <div>
                  <Heading level={4} size="sm">
                    {section.title}
                  </Heading>
                  <p className={styles.dossierSummary}>{section.summary}</p>
                </div>

                {sectionItems.map((item) => {
                  const chosen = state.findingRatings[item.id] ?? 'ok'
                  const radioName = `${groupPrefix}-item-${item.id}`
                  const fb = feedbackByItemId.get(item.id)
                  const badge = fb ? feedbackBadge(fb.status) : undefined

                  return (
                    <fieldset key={item.id} className={styles.itemFieldset}>
                      <legend className={styles.itemLegend}>{item.title}</legend>
                      <p className={styles.evidence}>{item.evidence}</p>

                      <div className={styles.ratingRow}>
                        {FINDING_RATINGS.map((rating) => {
                          const checked = chosen === rating
                          return (
                            <label
                              key={rating}
                              className={
                                checked ? baseStyles.optionCardSelected : baseStyles.optionCard
                              }
                            >
                              <input
                                type="radio"
                                name={radioName}
                                value={rating}
                                checked={checked}
                                onChange={() =>
                                  dispatch({ type: 'rateFinding', itemId: item.id, rating })
                                }
                              />
                              <span className={baseStyles.optionTitle}>
                                {RATING_LABELS[rating]}
                              </span>
                            </label>
                          )
                        })}
                      </div>

                      {fb && badge && (
                        <div
                          className={
                            fb.status === 'blocker-missed' || fb.status === 'overblocked'
                              ? baseStyles.feedbackMiss
                              : baseStyles.feedbackGood
                          }
                        >
                          <div className={baseStyles.feedbackHeading}>
                            <Badge tone={badge.tone}>{badge.label}</Badge>
                            {item.category === 'security-as-reliability' && (
                              <Badge tone="neutral">Security as reliability</Badge>
                            )}
                          </div>
                          <p className={baseStyles.feedbackText}>{fb.note}</p>
                        </div>
                      )}
                    </fieldset>
                  )
                })}
              </div>
            )
          })}
        </div>

        <fieldset className={baseStyles.fieldset}>
          <legend className={baseStyles.legend}>Your launch readiness decision</legend>
          <div className={styles.decisionGrid}>
            {LAUNCH_DECISIONS.map((decisionId) => {
              const decision = LAUNCH_DECISION_CATALOG[decisionId]
              const checked = state.launchDecision === decisionId
              return (
                <label
                  key={decision.id}
                  className={checked ? baseStyles.optionCardSelected : baseStyles.optionCard}
                >
                  <input
                    type="radio"
                    name={`${groupPrefix}-launch-decision`}
                    value={decision.id}
                    checked={checked}
                    onChange={() => dispatch({ type: 'pickDecision', decision: decision.id })}
                  />
                  <span className={baseStyles.optionBody}>
                    <span className={baseStyles.optionTitle}>{decision.label}</span>{' '}
                    <span className={baseStyles.optionSummary}>{decision.summary}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>

        <div className={baseStyles.actionRow}>
          <Button variant="primary" disabled={!state.launchDecision} onClick={handleRunReview}>
            Play the launch
          </Button>
          <span className={baseStyles.counter}>
            {blockersMarkedCount} launch-blocking · {followUpsMarkedCount} follow-up
          </span>
          <Button
            variant="secondary"
            size="small"
            disabled={
              pickedRequestsCount === 0 &&
              blockersMarkedCount === 0 &&
              followUpsMarkedCount === 0 &&
              !state.launchDecision &&
              !engEval &&
              !reviewEval
            }
            onClick={handleReset}
          >
            Start over
          </Button>
          {newSeed && (
            <Button variant="secondary" size="small" onClick={() => handleReseed(newSeed())}>
              New seed
            </Button>
          )}
          {state.seed !== baseSeed && (
            <Button variant="secondary" size="small" onClick={() => handleReseed(baseSeed)}>
              Original seed
            </Button>
          )}
        </div>

        {state.reviewDirty && (
          <p className={baseStyles.note}>
            You changed a finding rating or launch decision — click Play the launch to replay.
          </p>
        )}

        <div role="status" className={baseStyles.feedbackRegion}>
          {reviewEval && (
            <>
              <div
                className={reviewEval.goalMet ? baseStyles.feedbackGood : baseStyles.feedbackMiss}
              >
                <div className={baseStyles.feedbackHeading}>
                  <Badge tone={reviewEval.goalMet ? 'success' : 'danger'}>
                    {reviewEval.verdict === 'defensible'
                      ? 'Defensible decision'
                      : reviewEval.verdict === 'too-loose'
                        ? 'Too loose'
                        : 'Too strict'}
                  </Badge>
                  <strong>{reviewEval.headline}</strong>
                </div>
                <p className={baseStyles.feedbackText}>{reviewEval.summary}</p>
              </div>

              <p className={styles.tradeoffNote}>{reviewEval.tradeoffNote}</p>

              <dl className={baseStyles.scoreGrid} aria-label="Played launch outcomes">
                <div className={baseStyles.scoreCard}>
                  <dt>Launch delay</dt>
                  <dd>{reviewEval.metrics.launchDelayDays} days</dd>
                </div>
                <div className={baseStyles.scoreCard}>
                  <dt>First 30-day SLO</dt>
                  <dd>{reviewEval.metrics.first30DaysSloPercent}%</dd>
                </div>
                <div className={baseStyles.scoreCard}>
                  <dt>Avoidable incidents</dt>
                  <dd>{reviewEval.metrics.incidentsInFirst30Days}</dd>
                </div>
                <div className={baseStyles.scoreCard}>
                  <dt>Blockers caught</dt>
                  <dd>
                    {reviewEval.metrics.blockersCaught} of {reviewEval.metrics.totalBlockers}
                  </dd>
                </div>
                <div className={baseStyles.scoreCard}>
                  <dt>Unnecessary blockers</dt>
                  <dd>{reviewEval.metrics.unnecessaryBlockers}</dd>
                </div>
              </dl>

              <div>
                <Heading level={4} size="sm">
                  How the launch played out
                </Heading>
                <ol className={styles.timelineList} aria-label="Played launch timeline">
                  {reviewEval.timeline.map((event) => (
                    <li
                      key={`${event.day}-${event.label}`}
                      className={
                        event.severity === 'good'
                          ? styles.timelineGood
                          : event.severity === 'watch'
                            ? styles.timelineWatch
                            : styles.timelineIncident
                      }
                    >
                      <strong>
                        {event.day}: {event.label}
                      </strong>
                      <span>{event.detail}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  )
}
