import { useId, useMemo, useReducer, type FormEvent } from 'react'

import {
  computeReferenceSolution,
  formatHeadroomPolicy,
  formatQuantity,
  reduceWorkshop,
  startWorkshop,
  UNIT_DEFINITIONS,
  UNITS_BY_DIMENSION,
  type CapacityWorkshop,
  type DecisionCheckResult,
  type DecisionWorkshopStep,
  type QuantityCheckResult,
  type QuantityWorkshopStep,
  type ReferenceSolution,
  type WorkshopAction,
  type WorkshopState,
} from '@sra/engine/capacity'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading, Table } from '../../ui'
import styles from './CapacityCalculator.module.css'

export interface CapacityWorkshopPlayerProps {
  readonly workshop: CapacityWorkshop
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (result: { readonly workshopId: string; readonly seed: number }) => void
}

function quantityBadge(result: QuantityCheckResult): {
  readonly tone: 'success' | 'danger'
  readonly label: string
} {
  switch (result.status) {
    case 'correct':
      return { tone: 'success', label: 'Within tolerance' }
    case 'off':
      return {
        tone: 'danger',
        label: result.direction === 'too-low' ? 'Too low' : 'Too high',
      }
    case 'missing':
      return { tone: 'danger', label: 'Missing' }
    case 'invalid':
      return { tone: 'danger', label: 'Invalid' }
    default:
      return result satisfies never
  }
}

function decisionBadge(result: DecisionCheckResult): {
  readonly tone: 'success' | 'danger'
  readonly label: string
} {
  switch (result.status) {
    case 'correct':
      return { tone: 'success', label: 'Sound design' }
    case 'wrong':
      return { tone: 'danger', label: 'Reconsider' }
    case 'missing':
      return { tone: 'danger', label: 'Missing' }
    default:
      return result satisfies never
  }
}

export function CapacityWorkshopPlayer({
  workshop,
  initialSeed,
  newSeed,
  onGoalMet,
}: CapacityWorkshopPlayerProps) {
  const baseSeed = initialSeed ?? workshop.exercise.seed
  const [state, dispatch] = useReducer(
    (current: WorkshopState, action: WorkshopAction) => reduceWorkshop(workshop, current, action),
    baseSeed,
    (seed) => startWorkshop(workshop, seed)
  )

  const solution = useMemo(
    () => computeReferenceSolution(workshop.exercise, state.seed),
    [workshop.exercise, state.seed]
  )

  const idPrefix = useId()
  const tolerancePercent = Math.round(workshop.exercise.tolerance * 100)
  const headroomText = formatHeadroomPolicy(
    workshop.exercise.headroom,
    workshop.exercise.failureDomain
  )
  const activeStep = workshop.steps[state.currentIndex]
  const nextStep = workshop.steps[state.currentIndex + 1]
  const isCurrentComplete = state.completedStepIds.includes(activeStep.id)

  function dispatchAndNotify(action: WorkshopAction) {
    const next = reduceWorkshop(workshop, state, action)
    dispatch(action)
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({ workshopId: workshop.id, seed: next.seed })
    }
  }

  return (
    <div className={styles.calculator}>
      <Card as="section" aria-labelledby={`${idPrefix}-title`}>
        <div className={styles.headerRow}>
          <div>
            <Heading level={2} id={`${idPrefix}-title`}>
              {workshop.title}
            </Heading>
            <p className={styles.description}>{workshop.summary}</p>
          </div>
          <div className={styles.badges}>
            <Badge tone="neutral">{workshop.product}</Badge>
            <Badge tone="accent">±{tolerancePercent}% tolerance</Badge>
            <Badge tone="neutral">Headroom {headroomText}</Badge>
            <Badge tone={state.goalMet ? 'success' : 'neutral'}>
              {state.goalMet ? 'Goal met' : 'In progress'}
            </Badge>
          </div>
        </div>

        <ul className={styles.messages} aria-label="Design review briefing">
          {workshop.briefing.map((line) => {
            const who = characters[line.speaker]
            return (
              <li key={`${line.speaker}:${line.text}`} className={styles.message}>
                <strong>{who ? who.name : line.speaker}:</strong> {line.text}
              </li>
            )
          })}
        </ul>

        <p className={styles.credit}>{workshop.credit}</p>

        {newSeed && (
          <div className={styles.variantBar}>
            <span className={styles.note}>Variant seed #{state.seed}</span>
            <div className={styles.buttonGroup}>
              <Button
                variant="secondary"
                size="small"
                onClick={() => dispatch({ type: 'reseed', seed: newSeed() })}
              >
                New numbers
              </Button>
              {state.seed !== baseSeed && (
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => dispatch({ type: 'reseed', seed: baseSeed })}
                >
                  Original numbers
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>

      <nav aria-label="Workshop steps">
        <ol className={styles.stepList}>
          {workshop.steps.map((step, index) => {
            const solved = state.completedStepIds.includes(step.id)
            return (
              <li key={step.id}>
                <button
                  type="button"
                  className={styles.stepButton}
                  aria-current={index === state.currentIndex ? 'step' : undefined}
                  onClick={() => dispatch({ type: 'selectStep', index })}
                >
                  {index + 1}. {step.title}
                  {solved && (
                    <>
                      {' '}
                      <span className={styles.solvedMark}>(done)</span>
                    </>
                  )}
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <p className={styles.progressNote} role="status" aria-live="polite">
        {state.goalMet
          ? `Goal met: all ${workshop.steps.length} steps complete. Write your design document in the Keep below.`
          : `${state.completedStepIds.length} of ${workshop.steps.length} steps complete.`}
      </p>

      {activeStep.kind === 'decision' ? (
        <DecisionStepCard
          idPrefix={idPrefix}
          stepNumber={state.currentIndex + 1}
          step={activeStep}
          solution={solution}
          selectedOptionId={state.decisionSelections[activeStep.id]}
          result={state.decisionResults[activeStep.id]}
          onSelectOption={(optionId) =>
            dispatch({ type: 'selectOption', stepId: activeStep.id, optionId })
          }
          onCheck={() => dispatchAndNotify({ type: 'checkDecision', stepId: activeStep.id })}
          onReset={() => dispatch({ type: 'resetStep', stepId: activeStep.id })}
        />
      ) : (
        <QuantityStepCard
          idPrefix={idPrefix}
          stepNumber={state.currentIndex + 1}
          step={activeStep}
          workshop={workshop}
          solution={solution}
          state={state}
          tolerancePercent={tolerancePercent}
          onSetValue={(rawValue) =>
            dispatch({ type: 'setQuantityValue', quantityId: activeStep.quantityId, rawValue })
          }
          onSetUnit={(unit) =>
            dispatch({ type: 'setQuantityUnit', quantityId: activeStep.quantityId, unit })
          }
          onCheck={() =>
            dispatchAndNotify({
              type: 'checkQuantity',
              stepId: activeStep.id,
              quantityId: activeStep.quantityId,
            })
          }
          onToggleWorked={() =>
            dispatch({ type: 'toggleWorkedStep', quantityId: activeStep.quantityId })
          }
          onReset={() => dispatch({ type: 'resetStep', stepId: activeStep.id })}
        />
      )}

      {isCurrentComplete && (
        <Card as="section" aria-label="Step takeaway">
          <Heading level={3} size="md">
            What this step showed
          </Heading>
          <p className={styles.takeawayBody}>{activeStep.takeaway}</p>
          {nextStep && (
            <Button
              variant="primary"
              onClick={() => dispatch({ type: 'selectStep', index: state.currentIndex + 1 })}
            >
              Next step: {nextStep.title}
            </Button>
          )}
        </Card>
      )}
    </div>
  )
}

interface DecisionStepCardProps {
  readonly idPrefix: string
  readonly stepNumber: number
  readonly step: DecisionWorkshopStep
  readonly solution: ReferenceSolution
  readonly selectedOptionId?: string
  readonly result?: DecisionCheckResult
  readonly onSelectOption: (optionId: string) => void
  readonly onCheck: () => void
  readonly onReset: () => void
}

function DecisionStepCard({
  idPrefix,
  stepNumber,
  step,
  solution,
  selectedOptionId,
  result,
  onSelectOption,
  onCheck,
  onReset,
}: DecisionStepCardProps) {
  const relevantGivens = step.relevantGivenIds
    ? solution.givens.items.filter((item) => step.relevantGivenIds?.includes(item.id))
    : []
  const badge = result ? decisionBadge(result) : undefined

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onCheck()
  }

  return (
    <Card as="section" aria-labelledby={`${idPrefix}-${step.id}-heading`}>
      <Heading level={3} id={`${idPrefix}-${step.id}-heading`}>
        {stepNumber}. {step.title}
      </Heading>
      <p className={styles.description}>{step.summary}</p>

      {step.diagram && (
        <pre className={styles.diagram} aria-label="Single-machine architecture diagram">
          {step.diagram}
        </pre>
      )}

      {relevantGivens.length > 0 && (
        <Table
          caption={`Workload givens for ${step.title}`}
          rowHeader="given"
          columns={[
            { id: 'given', header: 'Given' },
            { id: 'value', header: 'Value', align: 'end' },
            { id: 'assumption', header: 'Assumption' },
          ]}
          rows={relevantGivens.map((item) => ({
            id: item.id,
            cells: {
              given: item.label,
              value: <span className={styles.mono}>{item.value}</span>,
              assumption: item.assumption,
            },
          }))}
        />
      )}

      {step.showSizingSummary && (
        <Table
          caption={`Sized architecture summary for variant seed #${solution.seed}`}
          rowHeader="resource"
          columns={[
            { id: 'resource', header: 'Resource' },
            { id: 'estimate', header: 'Reference size', align: 'end' },
          ]}
          rows={solution.orderedQuantities.map((quantity) => ({
            id: quantity.id,
            cells: {
              resource: quantity.label,
              estimate: <span className={styles.mono}>{quantity.formatted}</span>,
            },
          }))}
        />
      )}

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <fieldset className={styles.optionGroup}>
          <legend className={styles.quantityLegend}>{step.question}</legend>
          {step.options.map((option) => (
            <label key={option.id} className={styles.optionLabel}>
              <input
                type="radio"
                name={`${idPrefix}-${step.id}`}
                value={option.id}
                checked={selectedOptionId === option.id}
                onChange={() => onSelectOption(option.id)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>

        <div className={styles.actions}>
          <Button type="submit">Check answer</Button>
          <Button variant="secondary" onClick={onReset}>
            Clear selection
          </Button>
        </div>

        {result && badge && (
          <div
            role="status"
            aria-live="polite"
            className={result.status === 'correct' ? styles.feedbackPass : styles.feedbackError}
          >
            <div className={styles.feedbackHeader}>
              <Badge tone={badge.tone}>{badge.label}</Badge>
            </div>
            <p className={styles.feedbackText}>
              {result.status === 'missing' ? result.message : result.explanation}
            </p>
          </div>
        )}
      </form>
    </Card>
  )
}

interface QuantityStepCardProps {
  readonly idPrefix: string
  readonly stepNumber: number
  readonly step: QuantityWorkshopStep
  readonly workshop: CapacityWorkshop
  readonly solution: ReferenceSolution
  readonly state: WorkshopState
  readonly tolerancePercent: number
  readonly onSetValue: (rawValue: string) => void
  readonly onSetUnit: (
    unit: WorkshopState['quantityDrafts'][QuantityWorkshopStep['quantityId']]['unit']
  ) => void
  readonly onCheck: () => void
  readonly onToggleWorked: () => void
  readonly onReset: () => void
}

function QuantityStepCard({
  idPrefix,
  stepNumber,
  step,
  workshop,
  solution,
  state,
  tolerancePercent,
  onSetValue,
  onSetUnit,
  onCheck,
  onToggleWorked,
  onReset,
}: QuantityStepCardProps) {
  const spec = workshop.exercise.quantities.find((item) => item.id === step.quantityId)!
  const quantity = solution.quantities[step.quantityId]
  const draft = state.quantityDrafts[step.quantityId]
  const result = state.quantityResults[step.quantityId]
  const attempts = state.quantityAttempts[step.quantityId]
  const showWorked = state.showWorkedSteps[step.quantityId]
  const units = UNITS_BY_DIMENSION[spec.dimension]
  const valueId = `${idPrefix}-${step.id}-value`
  const unitId = `${idPrefix}-${step.id}-unit`
  const hintId = `${idPrefix}-${step.id}-hint`
  const feedbackId = `${idPrefix}-${step.id}-feedback`
  const hasError = result !== undefined && result.status !== 'correct'
  const describedBy = result ? `${hintId} ${feedbackId}` : hintId
  const badge = result ? quantityBadge(result) : undefined

  const relevantGivens = solution.givens.items.filter((item) =>
    step.relevantGivenIds.includes(item.id)
  )

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onCheck()
  }

  return (
    <Card as="section" aria-labelledby={`${idPrefix}-${step.id}-heading`}>
      <Heading level={3} id={`${idPrefix}-${step.id}-heading`}>
        {stepNumber}. {step.title}
      </Heading>
      <p className={styles.description}>{step.summary}</p>
      <p className={styles.note}>
        Estimates within ±{tolerancePercent}% of the reference sum pass. SI decimal prefixes apply
        (1 KB = 1,000 B; 1 Gbps = 1,000 Mbps); rounding 86,400 s/day to 100,000 stays well inside
        tolerance.
      </p>

      <Table
        caption={`Givens for ${step.title}`}
        rowHeader="given"
        columns={[
          { id: 'given', header: 'Given' },
          { id: 'value', header: 'Value', align: 'end' },
          { id: 'assumption', header: 'Assumption' },
        ]}
        rows={relevantGivens.map((item) => ({
          id: item.id,
          cells: {
            given: item.label,
            value: <span className={styles.mono}>{item.value}</span>,
            assumption: item.assumption,
          },
        }))}
      />

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <fieldset className={styles.quantityCard}>
          <legend className={styles.quantityLegend}>{spec.label}</legend>
          <p id={hintId} className={styles.hint}>
            {spec.hint}
          </p>

          <div className={styles.inputRow}>
            <div className={styles.controlField}>
              <label htmlFor={valueId} className={styles.controlLabel}>
                {spec.label}
              </label>
              <input
                id={valueId}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className={styles.input}
                value={draft.rawValue}
                aria-describedby={describedBy}
                aria-invalid={hasError || undefined}
                onChange={(event) => onSetValue(event.target.value)}
              />
            </div>

            {units.length > 1 ? (
              <div className={styles.controlField}>
                <label htmlFor={unitId} className={styles.controlLabel}>
                  Unit<span className={styles.srOnly}> for {spec.label}</span>
                </label>
                <select
                  id={unitId}
                  className={styles.select}
                  value={draft.unit}
                  onChange={(event) => {
                    const selected = units.find((unit) => unit === event.target.value)
                    if (selected) onSetUnit(selected)
                  }}
                >
                  {units.map((unit) => (
                    <option key={unit} value={unit}>
                      {UNIT_DEFINITIONS[unit].label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className={styles.fixedUnit}>
                <span className={styles.controlLabel}>Unit</span>
                <span className={styles.fixedUnitValue}>{UNIT_DEFINITIONS[draft.unit].label}</span>
              </div>
            )}
          </div>

          {result && badge && (
            <div
              id={feedbackId}
              role="status"
              aria-live="polite"
              className={result.status === 'correct' ? styles.feedbackPass : styles.feedbackError}
            >
              <div className={styles.feedbackHeader}>
                <Badge tone={badge.tone}>{badge.label}</Badge>
                {result.status === 'off' && result.mistake && (
                  <span className={styles.mistakeName}>Likely mistake: {result.mistake.title}</span>
                )}
              </div>
              <p className={styles.feedbackText}>{result.message}</p>
            </div>
          )}
        </fieldset>

        <div className={styles.actions}>
          <Button type="submit">Check estimate</Button>
          <Button variant="secondary" onClick={onReset}>
            Clear input
          </Button>
          {attempts > 0 && (
            <Button variant="secondary" aria-expanded={showWorked} onClick={onToggleWorked}>
              {showWorked
                ? 'Hide worked reference calculation'
                : 'Show worked reference calculation'}
            </Button>
          )}
        </div>
      </form>

      {attempts > 0 && showWorked && (
        <article className={styles.workedCard} aria-label="Worked reference calculation">
          <div className={styles.workedHeader}>
            <Heading level={4}>{quantity.label}</Heading>
            <Badge tone="accent">{quantity.formatted}</Badge>
          </div>
          <p className={styles.note}>
            Accepted range:{' '}
            <span className={styles.mono}>
              {formatQuantity(quantity.minAcceptable, quantity.preferredUnit)} –{' '}
              {formatQuantity(quantity.maxAcceptable, quantity.preferredUnit)}
            </span>
          </p>
          <ol className={styles.steps}>
            {quantity.steps.map((workedStep) => (
              <li key={workedStep.label} className={styles.step}>
                <span className={styles.stepLabel}>{workedStep.label}:</span>{' '}
                <span className={styles.mono}>{workedStep.formula}</span> ={' '}
                <strong className={styles.mono}>{workedStep.result}</strong>
              </li>
            ))}
          </ol>
        </article>
      )}
    </Card>
  )
}
