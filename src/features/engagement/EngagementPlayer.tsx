import { useId, useReducer, useState } from 'react'

import {
  allTeamsPicked,
  capacityUsedFor,
  ENGAGEMENT_MODEL_CATALOG,
  ENGAGEMENT_MODELS,
  findResponseOption,
  HARMFUL_TRAP_CATALOG,
  reduceEngagement,
  startEngagement,
  summarizeToil,
  type EngagementAction,
  type EngagementScenario,
  type EngagementState,
} from '@sra/engine/engagement'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading, Table } from '../../ui'
import styles from './EngagementPlayer.module.css'

export interface EngagementPlayerProps {
  readonly scenario: EngagementScenario
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (result: { readonly scenarioId: string; readonly seed: number }) => void
}

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`
}

export function EngagementPlayer({
  scenario,
  initialSeed,
  newSeed,
  onGoalMet,
}: EngagementPlayerProps) {
  const baseSeed = initialSeed ?? scenario.seed
  const [state, dispatch] = useReducer(
    (current: EngagementState, action: EngagementAction) =>
      reduceEngagement(scenario, current, action),
    baseSeed,
    (seed) => startEngagement(scenario, seed)
  )
  const [announcement, setAnnouncement] = useState('')
  const groupPrefix = useId()

  const capacityUsed = capacityUsedFor(scenario, state.modelPicks)
  const overCapacity = capacityUsed > scenario.sreCapacityUnits
  const readyToSimulate = allTeamsPicked(scenario, state.modelPicks)
  const pickedTeamsCount = scenario.teams.filter(
    (team) => state.modelPicks[team.id] !== undefined
  ).length

  const report = scenario.healthReport
  const toil = summarizeToil(report)
  const selectedSet = new Set(state.selectedResponseIds)

  const healthEval = state.healthEvaluation
  const feedbackByOptionId = new Map(
    (healthEval?.feedback ?? []).map((item) => [item.optionId, item])
  )

  function handleRunEngagement() {
    const next = reduceEngagement(scenario, state, { type: 'runEngagement' })
    dispatch({ type: 'runEngagement' })
    if (next.engagementEvaluation) setAnnouncement(next.engagementEvaluation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
    }
  }

  function handleCheckResponses() {
    const next = reduceEngagement(scenario, state, { type: 'checkResponses' })
    dispatch({ type: 'checkResponses' })
    if (next.healthEvaluation) setAnnouncement(next.healthEvaluation.summary)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ scenarioId: scenario.id, seed: next.seed })
    }
  }

  function handleReset() {
    dispatch({ type: 'reset' })
    setAnnouncement('Reset the engagement choices and on-call health response picks.')
  }

  function handleReseed(seed: number) {
    dispatch({ type: 'reseed', seed })
    setAnnouncement('Shuffled the on-call response options and re-seeded the two-quarter outcomes.')
  }

  const healthMetricColumns = [
    { id: 'metric', header: 'Metric' },
    { id: 'actual', header: report.periodLabel },
    { id: 'benchmark', header: 'Healthy benchmark' },
    { id: 'status', header: 'Health' },
    { id: 'detail', header: 'What it means' },
  ] as const

  const healthMetricRows = report.metrics.map((row) => ({
    id: row.id,
    cells: {
      metric: row.metric,
      actual: row.actual,
      benchmark: row.benchmark,
      status: (
        <Badge
          tone={
            row.status === 'healthy' ? 'success' : row.status === 'warning' ? 'accent' : 'danger'
          }
        >
          {row.status === 'healthy' ? 'Healthy' : row.status === 'warning' ? 'Watch' : 'Unhealthy'}
        </Badge>
      ),
      detail: row.detail,
    },
  }))

  const toilColumns = [
    { id: 'task', header: 'Repetitive manual work (toil)' },
    { id: 'weeks', header: 'Engineer-weeks', align: 'end' as const },
    { id: 'cost', header: 'Quarterly cost', align: 'end' as const },
    { id: 'description', header: 'What engineers do by hand' },
  ] as const

  const toilRows = [
    ...report.toilCategories.map((category) => ({
      id: category.id,
      cells: {
        task: category.label,
        weeks: `${category.engineerWeeks} eng-wks`,
        cost: formatUsd(category.engineerWeeks * report.costPerEngineerWeekUsd),
        description: category.description,
      },
    })),
    {
      id: 'toil-total',
      cells: {
        task: 'Total toil (vs. 50% ceiling: 48 eng-wks)',
        weeks: `${toil.toilEngineerWeeks} of ${report.totalEngineerWeeks} eng-wks (${toil.toilPercent}%)`,
        cost: formatUsd(toil.toilCostUsd),
        description: `${toil.overCeilingWeeks} engineer-weeks (${formatUsd(toil.overCeilingCostUsd)}) above the 50% SRE ceiling; only ${toil.projectEngineerWeeks} eng-wks (${toil.projectPercent}%) remain for features and reliability engineering.`,
      },
    },
  ]

  const rotationColumns = [
    { id: 'engineer', header: 'Engineer' },
    { id: 'shifts', header: 'Primary shifts', align: 'end' as const },
    { id: 'share', header: 'Share of quarter', align: 'end' as const },
    { id: 'pages', header: 'Total pages', align: 'end' as const },
    { id: 'ooh', header: 'Out-of-hours', align: 'end' as const },
    { id: 'note', header: 'Rotation notes' },
  ] as const

  const rotationRows = report.rotation.map((member) => {
    const share = Math.round((member.shifts / report.totalShifts) * 100)
    return {
      id: member.id,
      cells: {
        engineer: `${member.name} (${member.role})`,
        shifts: `${member.shifts} of ${report.totalShifts}`,
        share: `${share}%`,
        pages: String(member.pages),
        ooh: String(member.outOfHoursPages),
        note: member.note,
      },
    }
  })

  const barWidth = 560
  const toilBarWidth = Math.round((toil.toilEngineerWeeks / report.totalEngineerWeeks) * barWidth)
  const projectBarWidth = barWidth - toilBarWidth
  const ceilingX = Math.round((report.toilCeilingPercent / 100) * barWidth)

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
              Part 1: {state.partOneMet ? 'Done' : 'In progress'}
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

      <Card as="section" aria-label="Choose an engagement model for three Inkwell teams">
        <Heading level={3} size="md">
          1. Choose an engagement model for three Inkwell teams
        </Heading>
        <p className={styles.sectionIntro}>{scenario.sreCapacityNote}</p>

        <ul className={styles.modelGuide} aria-label="SRE engagement models on offer">
          {ENGAGEMENT_MODELS.map((modelId) => {
            const model = ENGAGEMENT_MODEL_CATALOG[modelId]
            return (
              <li key={model.id} className={styles.modelGuideCard}>
                <div className={styles.modelGuideHead}>
                  <strong>{model.label}</strong>
                  <Badge tone={model.capacityCost === 0 ? 'neutral' : 'accent'}>
                    {model.capacityCost} {model.capacityCost === 1 ? 'unit' : 'units'}
                  </Badge>
                </div>
                <p className={styles.modelGuideText}>{model.summary}</p>
              </li>
            )
          })}
        </ul>

        <div
          className={overCapacity ? styles.capacityBannerOver : styles.capacityBanner}
          aria-label="SRE capacity allocation"
        >
          <div>
            <strong>SRE capacity allocated:</strong> {capacityUsed} of {scenario.sreCapacityUnits}{' '}
            units
          </div>
          <Badge tone={overCapacity ? 'danger' : capacityUsed > 0 ? 'success' : 'neutral'}>
            {overCapacity
              ? `Over capacity by ${capacityUsed - scenario.sreCapacityUnits} ${capacityUsed - scenario.sreCapacityUnits === 1 ? 'unit' : 'units'}`
              : `${scenario.sreCapacityUnits - capacityUsed} ${scenario.sreCapacityUnits - capacityUsed === 1 ? 'unit' : 'units'} remaining`}
          </Badge>
        </div>

        <div className={styles.teamList}>
          {scenario.teams.map((team) => {
            const pickedModel = state.modelPicks[team.id]
            const radioName = `${groupPrefix}-team-${team.id}`

            return (
              <fieldset key={team.id} className={styles.fieldset}>
                <legend className={styles.legend}>{team.name}</legend>
                <p className={styles.teamService}>{team.service}</p>
                <p className={styles.teamRequest}>
                  <strong>What they are asking for:</strong> {team.request}
                </p>

                <dl className={styles.factsGrid}>
                  <div className={styles.factCard}>
                    <dt>Service maturity</dt>
                    <dd>{team.facts.maturity}</dd>
                  </div>
                  <div className={styles.factCard}>
                    <dt>Team size</dt>
                    <dd>{team.facts.engineers} engineers</dd>
                  </div>
                  <div className={styles.factCard}>
                    <dt>Shipping cadence</dt>
                    <dd>{team.facts.deploysPerWeek} deploys / week</dd>
                  </div>
                  <div className={styles.factCard}>
                    <dt>Pager load</dt>
                    <dd>
                      {team.facts.pagesPerWeek} pages / week ({team.facts.outOfHoursPagesPerWeek}{' '}
                      out-of-hours)
                    </dd>
                  </div>
                  <div className={styles.factCard}>
                    <dt>Repetitive manual work</dt>
                    <dd>{team.facts.toilPercent}% of week</dd>
                  </div>
                </dl>

                <p className={styles.toilDetail}>
                  <strong>Where the manual time goes:</strong> {team.facts.toilSummary}
                </p>

                <div className={styles.radioGrid}>
                  {ENGAGEMENT_MODELS.map((modelId) => {
                    const model = ENGAGEMENT_MODEL_CATALOG[modelId]
                    const checked = pickedModel === modelId
                    return (
                      <label
                        key={model.id}
                        className={checked ? styles.optionCardSelected : styles.optionCard}
                      >
                        <input
                          type="radio"
                          name={radioName}
                          value={model.id}
                          checked={checked}
                          onChange={() =>
                            dispatch({ type: 'pickModel', teamId: team.id, model: model.id })
                          }
                        />
                        <span className={styles.optionBody}>
                          <span className={styles.optionTitle}>{model.shortLabel}</span>
                          <span className={styles.optionSummary}>{model.bestFor}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )
          })}
        </div>

        <div className={styles.actionRow}>
          <Button variant="primary" disabled={!readyToSimulate} onClick={handleRunEngagement}>
            Play next two quarters
          </Button>
          <span className={styles.counter}>
            {pickedTeamsCount} of {scenario.teams.length} teams assigned · {capacityUsed} of{' '}
            {scenario.sreCapacityUnits} SRE units
          </span>
        </div>

        {state.engagementDirty && (
          <p className={styles.note}>
            You changed a team’s engagement model — click Play next two quarters to replay.
          </p>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {state.engagementEvaluation && state.engagementEvaluation.status === 'over-capacity' && (
            <div className={styles.feedbackMiss}>
              <div className={styles.feedbackHeading}>
                <Badge tone="danger">Over SRE capacity</Badge>
                <strong>
                  {state.engagementEvaluation.capacityUsed} of{' '}
                  {state.engagementEvaluation.capacityLimit} units requested
                </strong>
              </div>
              <p className={styles.feedbackText}>{state.engagementEvaluation.summary}</p>
            </div>
          )}

          {state.engagementEvaluation && state.engagementEvaluation.status === 'simulated' && (
            <>
              <div
                className={
                  state.engagementEvaluation.goalMet ? styles.feedbackGood : styles.feedbackMiss
                }
              >
                <p className={styles.feedbackText}>
                  <strong>
                    {state.engagementEvaluation.goalMet ? 'Part 1 met: ' : 'Adjust your plan: '}
                  </strong>
                  {state.engagementEvaluation.summary}
                </p>
              </div>

              <ul className={styles.resultList} aria-label="Two-quarter engagement outcomes">
                {state.engagementEvaluation.results.map((result) => {
                  const good = result.fit === 'best'
                  const fitLabel =
                    result.fit === 'best'
                      ? 'Best fit'
                      : result.fit === 'tempting-misfit'
                        ? 'Tempting misfit'
                        : 'Misfit'
                  return (
                    <li
                      key={result.teamId}
                      className={good ? styles.feedbackGood : styles.feedbackMiss}
                    >
                      <div className={styles.feedbackHeading}>
                        <strong>
                          {result.teamName} — {ENGAGEMENT_MODEL_CATALOG[result.model].label}
                        </strong>
                        <Badge tone={good ? 'success' : 'danger'}>{fitLabel}</Badge>
                        <Badge tone="neutral">End of Q2: {result.endPagesPerWeek} pages/wk</Badge>
                        <Badge tone="neutral">Toil: {result.endToilPercent}%</Badge>
                      </div>
                      <p className={styles.feedbackText}>
                        <strong>{result.headline}.</strong> {result.explanation}
                      </p>
                      <ol className={styles.quarterList}>
                        <li>
                          <strong>{result.q1.label}:</strong> {result.q1.detail}
                        </li>
                        <li>
                          <strong>{result.q2.label}:</strong> {result.q2.detail}
                        </li>
                      </ol>
                      <p className={styles.feedbackText}>
                        <strong>Delivery impact:</strong> {result.velocityEffect}
                      </p>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </Card>

      <Card
        as="section"
        aria-label="Read the on-call health report and choose what to ask for and offer"
      >
        <Heading level={3} size="md">
          2. Read the on-call health report — then decide what to ask for and what to offer
        </Heading>
        <p className={styles.sectionIntro}>
          Review <strong>{report.teamName}’s</strong> {report.periodLabel} on-call health report (
          {report.teamEngineers} engineers × {report.weeksInPeriod} weeks ={' '}
          {report.totalEngineerWeeks} total engineer-weeks, valued at{' '}
          {formatUsd(report.costPerEngineerWeekUsd)} per engineer-week). Spot what is unhealthy, see
          toil as real money, and choose what to ask for and what to offer as the product or
          business partner.
        </p>

        <div className={styles.reportStack}>
          <Table
            caption={`${report.teamName} on-call health summary (${report.periodLabel})`}
            columns={healthMetricColumns}
            rows={healthMetricRows}
            rowHeader="metric"
          />

          <figure className={styles.chartFigure}>
            <Heading level={4} size="sm">
              Toil as cost: {toil.toilEngineerWeeks} of {report.totalEngineerWeeks} engineer-weeks (
              {formatUsd(toil.toilCostUsd)} / quarter)
            </Heading>
            <svg
              className={styles.chartSvg}
              viewBox="0 0 600 108"
              role="img"
              aria-label={`Stacked bar chart comparing ${report.teamName} quarterly engineering capacity: ${toil.toilEngineerWeeks} engineer-weeks (${toil.toilPercent}%, ${formatUsd(toil.toilCostUsd)}) spent on repetitive toil versus ${toil.projectEngineerWeeks} engineer-weeks (${toil.projectPercent}%, ${formatUsd(toil.projectCostUsd)}) on product and reliability projects. The 50% SRE toil ceiling sits at ${toil.ceilingEngineerWeeks} engineer-weeks, meaning the team is ${toil.overCeilingWeeks} engineer-weeks (${formatUsd(toil.overCeilingCostUsd)}) above the ceiling.`}
            >
              <g transform="translate(20, 26)">
                <text x="0" y="-8" fill="var(--text)" fontSize="12" fontWeight="600">
                  Toil: {toil.toilEngineerWeeks} eng-wks ({toil.toilPercent}% ·{' '}
                  {formatUsd(toil.toilCostUsd)})
                </text>
                <text
                  x={barWidth}
                  y="-8"
                  textAnchor="end"
                  fill="var(--text)"
                  fontSize="12"
                  fontWeight="600"
                >
                  Engineering work: {toil.projectEngineerWeeks} eng-wks ({toil.projectPercent}%)
                </text>
                <rect x="0" y="0" width={toilBarWidth} height="32" rx="4" fill="var(--danger)" />
                <rect
                  x={toilBarWidth + 2}
                  y="0"
                  width={Math.max(0, projectBarWidth - 2)}
                  height="32"
                  rx="4"
                  fill="var(--success)"
                />
                <line
                  x1={ceilingX}
                  y1="-4"
                  x2={ceilingX}
                  y2="46"
                  stroke="var(--text)"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                />
                <text
                  x={ceilingX}
                  y="62"
                  textAnchor="middle"
                  fill="var(--text)"
                  fontSize="12"
                  fontWeight="700"
                >
                  50% SRE ceiling ({toil.ceilingEngineerWeeks} eng-wks)
                </text>
              </g>
            </svg>
            <figcaption className={styles.chartCaption}>
              Text summary: Out of {report.totalEngineerWeeks} engineer-weeks (
              {formatUsd(toil.totalCostUsd)}) in {report.periodLabel}, {report.teamName} spent{' '}
              <strong>
                {toil.toilEngineerWeeks} engineer-weeks ({toil.toilPercent}%,{' '}
                {formatUsd(toil.toilCostUsd)})
              </strong>{' '}
              on repetitive manual toil — {toil.overCeilingWeeks} engineer-weeks (
              {formatUsd(toil.overCeilingCostUsd)}) over the {report.toilCeilingPercent}% SRE
              ceiling, leaving only {toil.projectEngineerWeeks} engineer-weeks (
              {formatUsd(toil.projectCostUsd)}) for features and reliability improvements.
            </figcaption>
          </figure>

          <Table
            caption={`Where the ${toil.toilEngineerWeeks} engineer-weeks (${formatUsd(toil.toilCostUsd)}) of toil went`}
            columns={toilColumns}
            rows={toilRows}
            rowHeader="task"
          />

          <Table
            caption={`Who carried the primary pager (${report.totalShifts} weekly shifts)`}
            columns={rotationColumns}
            rows={rotationRows}
            rowHeader="engineer"
          />
        </div>

        <p className={styles.sectionIntro}>
          As the product or business partner, choose every helpful action to ask SRE & Engineering
          for and every helpful commitment to offer in return — while leaving out harmful reactions
          that make on-call worse.
        </p>

        <div className={styles.responseColumns}>
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>What to ask SRE & Engineering for</legend>
            <div className={styles.optionList}>
              {state.askOptionOrder.map((optionId) => {
                const option = findResponseOption(scenario, optionId)
                if (!option) return null
                const checked = selectedSet.has(option.id)
                const fb = feedbackByOptionId.get(option.id)
                return (
                  <div key={option.id}>
                    <label className={checked ? styles.optionCardSelected : styles.optionCard}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => dispatch({ type: 'toggleResponse', optionId: option.id })}
                      />
                      <span className={styles.optionBody}>
                        <span className={styles.optionTitle}>{option.label}</span>
                        <span className={styles.optionSummary}>{option.summary}</span>
                      </span>
                    </label>
                    {fb && (
                      <div
                        className={
                          fb.status === 'helpful-picked' ? styles.feedbackGood : styles.feedbackMiss
                        }
                      >
                        <div className={styles.feedbackHeading}>
                          <Badge tone={fb.status === 'helpful-picked' ? 'success' : 'danger'}>
                            {fb.status === 'helpful-picked'
                              ? 'Helpful ask'
                              : HARMFUL_TRAP_CATALOG[fb.trap].label}
                          </Badge>
                        </div>
                        <p className={styles.feedbackText}>{fb.explanation}</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </fieldset>

          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>
              What to offer as the product or business partner
            </legend>
            <div className={styles.optionList}>
              {state.offerOptionOrder.map((optionId) => {
                const option = findResponseOption(scenario, optionId)
                if (!option) return null
                const checked = selectedSet.has(option.id)
                const fb = feedbackByOptionId.get(option.id)
                return (
                  <div key={option.id}>
                    <label className={checked ? styles.optionCardSelected : styles.optionCard}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => dispatch({ type: 'toggleResponse', optionId: option.id })}
                      />
                      <span className={styles.optionBody}>
                        <span className={styles.optionTitle}>{option.label}</span>
                        <span className={styles.optionSummary}>{option.summary}</span>
                      </span>
                    </label>
                    {fb && (
                      <div
                        className={
                          fb.status === 'helpful-picked' ? styles.feedbackGood : styles.feedbackMiss
                        }
                      >
                        <div className={styles.feedbackHeading}>
                          <Badge tone={fb.status === 'helpful-picked' ? 'success' : 'danger'}>
                            {fb.status === 'helpful-picked'
                              ? 'Helpful offer'
                              : HARMFUL_TRAP_CATALOG[fb.trap].label}
                          </Badge>
                        </div>
                        <p className={styles.feedbackText}>{fb.explanation}</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </fieldset>
        </div>

        <div className={styles.actionRow}>
          <Button
            variant="primary"
            disabled={state.selectedResponseIds.length === 0}
            onClick={handleCheckResponses}
          >
            Check asks and offers
          </Button>
          <span className={styles.counter}>{state.selectedResponseIds.length} selected</span>
          <Button
            variant="secondary"
            size="small"
            disabled={
              pickedTeamsCount === 0 &&
              state.selectedResponseIds.length === 0 &&
              !state.engagementEvaluation &&
              !healthEval
            }
            onClick={handleReset}
          >
            Start over
          </Button>
          {newSeed && (
            <Button variant="secondary" size="small" onClick={() => handleReseed(newSeed())}>
              Shuffle options
            </Button>
          )}
          {state.seed !== baseSeed && (
            <Button variant="secondary" size="small" onClick={() => handleReseed(baseSeed)}>
              Original order
            </Button>
          )}
        </div>

        {state.healthDirty && (
          <p className={styles.note}>
            You updated your asks or offers — click Check asks and offers to re-check.
          </p>
        )}

        <div role="status" className={styles.feedbackRegion}>
          {healthEval && (
            <>
              <div className={healthEval.goalMet ? styles.feedbackGood : styles.feedbackMiss}>
                <p className={styles.feedbackText}>
                  <strong>
                    {healthEval.goalMet ? 'Part 2 met: ' : 'Revise your asks and offers: '}
                  </strong>
                  {healthEval.summary}
                </p>
              </div>

              <dl className={styles.scoreGrid} aria-label="Projected next-quarter on-call health">
                <div className={styles.scoreCard}>
                  <dt>Projected pages / shift</dt>
                  <dd>
                    {healthEval.projected.pagesPerShift} (was {report.pagesPerShift})
                  </dd>
                </div>
                <div className={styles.scoreCard}>
                  <dt>Projected toil share</dt>
                  <dd>
                    {healthEval.projected.toilPercent}% ({healthEval.projected.toilEngineerWeeks}{' '}
                    eng-wks)
                  </dd>
                </div>
                <div className={styles.scoreCard}>
                  <dt>Toil recovered / quarter</dt>
                  <dd>
                    {healthEval.projected.recoveredEngineerWeeks} eng-wks (
                    {formatUsd(healthEval.projected.recoveredCostUsd)})
                  </dd>
                </div>
                <div className={styles.scoreCard}>
                  <dt>Heaviest pager share</dt>
                  <dd>
                    {healthEval.projected.maxRotationSharePercent}% (was{' '}
                    {toil.maxRotationSharePercent}%)
                  </dd>
                </div>
              </dl>

              {healthEval.trapsEncountered.length > 0 && (
                <div>
                  <Heading level={4} size="sm">
                    Harmful reactions spotted
                  </Heading>
                  <ul className={styles.trapList} aria-label="Harmful reactions spotted">
                    {healthEval.trapsEncountered.map((trapId) => {
                      const trap = HARMFUL_TRAP_CATALOG[trapId]
                      return (
                        <li key={trapId} className={styles.trapItem}>
                          <strong>{trap.label}:</strong> {trap.summary}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {healthEval.missedHints.length > 0 && (
                <div>
                  <Heading level={4} size="sm">
                    Still unaddressed in the report
                  </Heading>
                  <ul className={styles.hintList} aria-label="Unaddressed report issues">
                    {healthEval.missedHints.map((hint) => (
                      <li key={hint} className={styles.hintItem}>
                        {hint}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </Card>
    </div>
  )
}
