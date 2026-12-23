import { useId, useMemo, useReducer, type FormEvent } from 'react'

import {
  computeReferenceSolution,
  formatHeadroomPolicy,
  formatQuantity,
  reduceCalculator,
  startCalculator,
  UNIT_DEFINITIONS,
  UNITS_BY_DIMENSION,
  type CalculatorAction,
  type CalculatorState,
  type CapacityExercise,
  type QuantityCheckResult,
} from '@sra/engine/capacity'
import { characters } from '../../content/characters'
import { Badge, Button, Card, Heading, Table } from '../../ui'
import styles from './CapacityCalculator.module.css'

export interface CapacityCalculatorProps {
  readonly exercise: CapacityExercise
  readonly initialSeed?: number
  readonly newSeed?: () => number
  readonly onGoalMet?: (result: {
    readonly exerciseId: string
    readonly seed: number
    readonly attempts: number
  }) => void
}

function resultBadge(result: QuantityCheckResult): {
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

export function CapacityCalculator({
  exercise,
  initialSeed,
  newSeed,
  onGoalMet,
}: CapacityCalculatorProps) {
  const baseSeed = initialSeed ?? exercise.seed
  const [state, dispatch] = useReducer(
    (current: CalculatorState, action: CalculatorAction) =>
      reduceCalculator(exercise, current, action),
    baseSeed,
    (seed) => startCalculator(exercise, seed)
  )

  const solution = useMemo(
    () => computeReferenceSolution(exercise, state.seed),
    [exercise, state.seed]
  )

  const idPrefix = useId()
  const tolerancePercent = Math.round(exercise.tolerance * 100)
  const headroomText = formatHeadroomPolicy(exercise.headroom, exercise.failureDomain)

  const givenRows = solution.givens.items.map((item) => ({
    id: item.id,
    cells: {
      given: item.label,
      value: <span className={styles.mono}>{item.value}</span>,
      assumption: item.assumption,
    },
  }))

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = reduceCalculator(exercise, state, { type: 'check' })
    dispatch({ type: 'check' })
    if (!state.goalMet && next.goalMet) {
      onGoalMet?.({
        exerciseId: exercise.id,
        seed: next.seed,
        attempts: next.attempts,
      })
    }
  }

  return (
    <div className={styles.calculator}>
      <Card as="section" aria-labelledby={`${idPrefix}-title`}>
        <div className={styles.headerRow}>
          <div>
            <Heading level={2} id={`${idPrefix}-title`}>
              {exercise.title}
            </Heading>
            <p className={styles.description}>{exercise.summary}</p>
          </div>
          <div className={styles.badges}>
            <Badge tone="neutral">{exercise.product}</Badge>
            <Badge tone="accent">±{tolerancePercent}% tolerance</Badge>
            <Badge tone="neutral">Headroom {headroomText}</Badge>
            <Badge tone={state.goalMet ? 'success' : 'neutral'}>
              {state.goalMet ? 'Goal met' : 'In progress'}
            </Badge>
          </div>
        </div>

        <ul className={styles.messages} aria-label="Design review briefing">
          {exercise.briefing.map((line) => {
            const who = characters[line.speaker]
            return (
              <li key={`${line.speaker}:${line.text}`} className={styles.message}>
                <strong>{who ? who.name : line.speaker}:</strong> {line.text}
              </li>
            )
          })}
        </ul>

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

      <Card as="section" aria-labelledby={`${idPrefix}-givens`}>
        <div className={styles.sectionHeader}>
          <div>
            <Heading level={3} id={`${idPrefix}-givens`}>
              Stated givens
            </Heading>
            <p className={styles.note}>
              Order-of-magnitude estimates within ±{tolerancePercent}% of the reference calculation
              pass. SI decimal prefixes apply (1 KB = 1,000 B; 1 Gbps = 1,000 Mbps); rounding 86,400
              s/day to 100,000 or using 1,024-based units stays well within tolerance.
            </p>
          </div>
        </div>

        <Table
          caption={`Capacity sizing givens for ${exercise.title}`}
          rowHeader="given"
          columns={[
            { id: 'given', header: 'Given' },
            { id: 'value', header: 'Value', align: 'end' },
            { id: 'assumption', header: 'Assumption' },
          ]}
          rows={givenRows}
        />
      </Card>

      <Card as="section" aria-labelledby={`${idPrefix}-estimates`}>
        <div className={styles.sectionHeader}>
          <div>
            <Heading level={3} id={`${idPrefix}-estimates`}>
              Your estimates
            </Heading>
            <p className={styles.note}>{exercise.prompt}</p>
          </div>
        </div>

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={styles.quantityList}>
            {exercise.quantities.map((spec) => {
              const draft = state.drafts[spec.id]
              const result = state.lastCheck?.results[spec.id]
              const units = UNITS_BY_DIMENSION[spec.dimension]
              const valueId = `${idPrefix}-${spec.id}-value`
              const unitId = `${idPrefix}-${spec.id}-unit`
              const hintId = `${idPrefix}-${spec.id}-hint`
              const feedbackId = `${idPrefix}-${spec.id}-feedback`
              const hasError = result !== undefined && result.status !== 'correct'
              const describedBy = result ? `${hintId} ${feedbackId}` : hintId
              const badge = result ? resultBadge(result) : undefined

              return (
                <fieldset key={spec.id} className={styles.quantityCard}>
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
                        onChange={(event) =>
                          dispatch({
                            type: 'setValue',
                            quantityId: spec.id,
                            rawValue: event.target.value,
                          })
                        }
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
                            if (selected) {
                              dispatch({
                                type: 'setUnit',
                                quantityId: spec.id,
                                unit: selected,
                              })
                            }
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
                        <span className={styles.fixedUnitValue}>
                          {UNIT_DEFINITIONS[draft.unit].label}
                        </span>
                      </div>
                    )}
                  </div>

                  {result && badge && (
                    <div
                      id={feedbackId}
                      className={
                        result.status === 'correct' ? styles.feedbackPass : styles.feedbackError
                      }
                    >
                      <div className={styles.feedbackHeader}>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                        {result.status === 'off' && result.mistake && (
                          <span className={styles.mistakeName}>
                            Likely mistake: {result.mistake.title}
                          </span>
                        )}
                      </div>
                      <p className={styles.feedbackText}>{result.message}</p>
                    </div>
                  )}
                </fieldset>
              )
            })}
          </div>

          <div className={styles.actions}>
            <Button type="submit">Check estimates</Button>
            <Button variant="secondary" onClick={() => dispatch({ type: 'reset' })}>
              Clear inputs
            </Button>
            {state.attempts > 0 && (
              <Button
                variant="secondary"
                aria-expanded={state.showWorkedSolution}
                onClick={() => dispatch({ type: 'toggleWorkedSolution' })}
              >
                {state.showWorkedSolution
                  ? 'Hide worked reference calculation'
                  : 'Show worked reference calculation'}
              </Button>
            )}
          </div>

          <div role="status" aria-live="polite" className={styles.statusRegion}>
            {state.lastCheck && (
              <p className={state.lastCheck.allCorrect ? styles.statusPass : styles.statusWarning}>
                {state.lastCheck.summary}
              </p>
            )}
          </div>
        </form>
      </Card>

      {state.attempts > 0 && state.showWorkedSolution && (
        <Card as="section" aria-labelledby={`${idPrefix}-worked`}>
          <div className={styles.sectionHeader}>
            <div>
              <Heading level={3} id={`${idPrefix}-worked`}>
                Worked reference calculation
              </Heading>
              <p className={styles.note}>
                Step-by-step reference math for variant seed #{state.seed}, with the acceptable ±
                {tolerancePercent}% range for each quantity.
              </p>
            </div>
          </div>

          <div className={styles.workedList}>
            {solution.orderedQuantities.map((quantity) => (
              <article key={quantity.id} className={styles.workedCard}>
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
                  {quantity.steps.map((step) => (
                    <li key={step.label} className={styles.step}>
                      <span className={styles.stepLabel}>{step.label}:</span>{' '}
                      <span className={styles.mono}>{step.formula}</span> ={' '}
                      <strong className={styles.mono}>{step.result}</strong>
                    </li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
