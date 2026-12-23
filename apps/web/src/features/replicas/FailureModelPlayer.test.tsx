import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { OUTCOME_LABELS, simulateScenario } from '@sra/engine/replicas'
import { FAILURE_MODEL_SET } from '@sra/engine/replicas/scenarios'
import { axeViolations } from '../../test/axe'
import { FailureModelPlayer } from './FailureModelPlayer'

describe('FailureModelPlayer', () => {
  it('plays the scenario set to its goal state, including one wrong prediction', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<FailureModelPlayer set={FAILURE_MODEL_SET} onGoalMet={onGoalMet} />)

    expect(
      screen.getByRole('heading', { level: 2, name: 'Distributed-systems failure models' })
    ).toBeVisible()
    expect(screen.getByText('In progress')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(
      '0 of 6 scenarios predicted correctly (goal: 5).'
    )
    expect(
      screen.getByRole('group', { name: 'Initial topology diagram' })
    ).toHaveAccessibleDescription(/Initial topology: 3 replicas across 3 zones/)
    expect(screen.getByRole('button', { name: 'Run simulation and compare' })).toBeDisabled()

    await user.click(screen.getByRole('radio', { name: OUTCOME_LABELS['split-brain'] }))
    await user.click(screen.getByRole('button', { name: 'Run simulation and compare' }))

    const firstComparison = screen.getByRole('region', { name: 'Simulation comparison' })
    expect(firstComparison).toHaveTextContent('Prediction missed')
    expect(firstComparison).toHaveTextContent(OUTCOME_LABELS['majority-failover-serves'])
    expect(firstComparison).toHaveTextContent(/Two of three replicas form a majority quorum/)
    expect(screen.getByRole('button', { name: /1\. Isolated leader.*\(missed\)/ })).toBeVisible()
    expect(onGoalMet).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Next scenario' }))

    for (let index = 1; index < FAILURE_MODEL_SET.scenarios.length; index += 1) {
      const scenario = FAILURE_MODEL_SET.scenarios[index]
      const expectedOutcome = simulateScenario(scenario).outcome.classification

      expect(
        screen.getByRole('heading', { level: 3, name: `${index + 1}. ${scenario.title}` })
      ).toBeVisible()
      await user.click(screen.getByRole('radio', { name: OUTCOME_LABELS[expectedOutcome] }))
      await user.click(screen.getByRole('button', { name: 'Run simulation and compare' }))

      const comparison = screen.getByRole('region', { name: 'Simulation comparison' })
      expect(comparison).toHaveTextContent('Prediction matched')
      expect(comparison).toHaveTextContent(scenario.explanation)
      expect(within(comparison).getByRole('list', { name: 'Execution trace' })).toBeVisible()

      if (index < FAILURE_MODEL_SET.scenarios.length - 1) {
        await user.click(screen.getByRole('button', { name: 'Next scenario' }))
      }
    }

    expect(screen.getByText('Goal met')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Goal met: 5 of 6 scenarios predicted correctly (required: 5).'
    )
    expect(onGoalMet).toHaveBeenCalledTimes(1)
    expect(onGoalMet).toHaveBeenCalledWith({
      setId: 'distributed-failure-models',
      correctCount: 5,
      firstTryCorrectCount: 5,
      totalScenarios: 6,
    })
  })

  it('supports retrying a missed scenario, reseeding, and resetting the set', async () => {
    const user = userEvent.setup()
    let seed = 800
    render(
      <FailureModelPlayer
        set={FAILURE_MODEL_SET}
        newSeed={() => {
          seed += 1
          return seed
        }}
      />
    )

    await user.click(screen.getByRole('radio', { name: OUTCOME_LABELS['split-brain'] }))
    await user.click(screen.getByRole('button', { name: 'Run simulation and compare' }))
    expect(screen.getByText('Prediction missed')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Try this scenario again' }))
    await user.click(
      screen.getByRole('radio', { name: OUTCOME_LABELS['majority-failover-serves'] })
    )
    await user.click(screen.getByRole('button', { name: 'Run simulation and compare' }))
    expect(screen.getByText('Prediction matched')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 of 6 scenarios predicted correctly (goal: 5).'
    )

    await user.click(screen.getByRole('button', { name: 'New tie-break seed' }))
    expect(screen.getByRole('status')).toHaveTextContent(
      '0 of 6 scenarios predicted correctly (goal: 5).'
    )

    await user.click(
      screen.getByRole('radio', { name: OUTCOME_LABELS['majority-failover-serves'] })
    )
    await user.click(screen.getByRole('button', { name: 'Run simulation and compare' }))
    expect(screen.getByText('Seed #801')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Reset set' }))
    expect(screen.getByRole('status')).toHaveTextContent(
      '0 of 6 scenarios predicted correctly (goal: 5).'
    )
  })

  it('is keyboard operable and passes axe accessibility checks before and after reveal', async () => {
    const user = userEvent.setup()
    render(<FailureModelPlayer set={FAILURE_MODEL_SET} />)

    expect(await axeViolations()).toEqual([])

    const targetRadio = screen.getByRole('radio', {
      name: OUTCOME_LABELS['majority-failover-serves'],
    })
    targetRadio.focus()
    await user.keyboard(' ')
    expect(targetRadio).toBeChecked()

    const submitButton = screen.getByRole('button', { name: 'Run simulation and compare' })
    submitButton.focus()
    await user.keyboard('{Enter}')

    expect(screen.getByText('Prediction matched')).toBeVisible()
    expect(
      screen.getByRole('group', { name: 'Post-simulation topology diagram' })
    ).toHaveAccessibleDescription(/Post-simulation topology: 3 replicas across 3 zones/)
    expect(await axeViolations()).toEqual([])
  })
})
