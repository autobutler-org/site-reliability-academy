import { useReducer } from 'react'

import {
  reduceProgression,
  startProgression,
  type BurnRateScenarioSet,
  type ProgressionAction,
  type ProgressionState,
} from '@sra/engine/burnrate'
import { Button, Card, Heading } from '../../ui'
import { BurnRateSimulator } from './BurnRateSimulator'
import styles from './BurnRateSimulator.module.css'

export interface BurnRateProgressionProps {
  readonly set: BurnRateScenarioSet
  readonly newSeed?: () => number
  readonly stepIntervalMs?: number
}

export function BurnRateProgression({ set, newSeed, stepIntervalMs }: BurnRateProgressionProps) {
  const [state, dispatch] = useReducer(
    (current: ProgressionState, action: ProgressionAction) =>
      reduceProgression(set, current, action),
    set,
    startProgression
  )

  const activeStep = set.steps[state.currentIndex]
  const completedCount = state.completedStepIds.length
  const allComplete = completedCount >= set.steps.length
  const isCurrentComplete = state.completedStepIds.includes(activeStep.id)
  const nextStep = set.steps[state.currentIndex + 1]

  return (
    <div className={styles.progression}>
      <nav aria-label="Progression steps">
        <ol className={styles.stepList}>
          {set.steps.map((step, index) => {
            const solved = state.completedStepIds.includes(step.id)
            return (
              <li key={step.id}>
                <button
                  type="button"
                  className={styles.stepButton}
                  aria-current={index === state.currentIndex ? 'step' : undefined}
                  onClick={() => dispatch({ type: 'selectStep', index })}
                >
                  {index + 1}. {step.label}
                  {solved && (
                    <>
                      {' '}
                      <span className={styles.solvedMark}>(solved)</span>
                    </>
                  )}
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <p className={styles.progressNote} role="status">
        {allComplete
          ? `All ${set.steps.length} steps complete. Write down your alert rules in the Keep below.`
          : `${completedCount} of ${set.steps.length} steps complete.`}
      </p>

      <BurnRateSimulator
        key={activeStep.id}
        scenario={activeStep.scenario}
        newSeed={newSeed}
        stepIntervalMs={stepIntervalMs}
        onGoalMet={() => dispatch({ type: 'markStepComplete', stepId: activeStep.id })}
      />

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
              Next step: {nextStep.label}
            </Button>
          )}
        </Card>
      )}
    </div>
  )
}
