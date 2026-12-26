import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { INKWELL_NOTEBOOKS_JOURNEYS } from '@sra/engine/journeys/scenarios'
import { axeViolations } from '../../test/axe'
import { JourneysPlayer } from './JourneysPlayer'

describe('JourneysPlayer', () => {
  it('renders without any text inputs and disables checking until every journey has a pick', () => {
    const { container } = render(<JourneysPlayer scenario={INKWELL_NOTEBOOKS_JOURNEYS} />)

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(
      screen.getByRole('heading', { level: 2, name: "Reliability from the customer's seat" })
    ).toBeVisible()
    expect(screen.getByText('In progress')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Check my choices' })).toBeDisabled()
  })

  it('flags every tempting wrong measurement trap, explains each miss, and reaches the goal state', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<JourneysPlayer scenario={INKWELL_NOTEBOOKS_JOURNEYS} onGoalMet={onGoalMet} />)

    const pickRegion = screen.getByRole('region', {
      name: 'Pick what to measure for each journey',
    })

    // Pick one of each of the four measurement traps while leaving the starting (wrong) order.
    await user.click(
      within(pickRegion).getByRole('radio', { name: /Average CPU usage on the editor servers/ })
    )
    await user.click(
      within(pickRegion).getByRole('radio', {
        name: /Share of payments approved inside the billing service/,
      })
    )
    await user.click(
      within(pickRegion).getByRole('radio', { name: /Mean \(average\) response time/ })
    )
    await user.click(
      within(pickRegion).getByRole('radio', {
        name: /Days since the last full data-center power failure/,
      })
    )

    const checkButton = screen.getByRole('button', { name: 'Check my choices' })
    expect(checkButton).toBeEnabled()
    await user.click(checkButton)

    expect(onGoalMet).not.toHaveBeenCalled()
    expect(screen.getByText('0 of 8')).toBeVisible()
    const trapsList = screen.getByRole('list', { name: 'Measurement traps spotted' })
    expect(within(trapsList).getByText(/Server-side number:/)).toBeVisible()
    expect(within(trapsList).getByText(/Measured behind the failure:/)).toBeVisible()
    expect(within(trapsList).getByText(/Average hides the slow tail:/)).toBeVisible()
    expect(within(trapsList).getByText(/Too rare to signal trouble:/)).toBeVisible()

    // Reorder journeys to canonical priority using the accessible rank select and Move up button.
    // Starting order for seed 301: checkout, search, export, write-and-save.
    const sortRegion = screen.getByRole('region', { name: 'Sort user journeys by importance' })
    await user.selectOptions(
      within(sortRegion).getByLabelText('Rank for Write and save a document'),
      '1'
    )
    expect(
      screen.getByText('You changed your ranking or picks — click Check my choices to re-score.')
    ).toBeVisible()

    // Pick all four good SLIs.
    await user.click(
      within(pickRegion).getByRole('radio', {
        name: /Share of save requests that succeed within 1 second/,
      })
    )
    await user.click(
      within(pickRegion).getByRole('radio', {
        name: /Share of checkout attempts that finish with a confirmed receipt/,
      })
    )
    await user.click(
      within(pickRegion).getByRole('radio', {
        name: /Share of search queries that return matching results/,
      })
    )
    await user.click(
      within(pickRegion).getByRole('radio', {
        name: /Share of requested backups that deliver a complete, downloadable archive/,
      })
    )

    await user.click(checkButton)
    expect(screen.getByText('Goal met')).toBeVisible()
    expect(screen.getByText('8 of 8')).toBeVisible()
    expect(screen.getAllByText(/In SRE words:/)).toHaveLength(4)
    expect(onGoalMet).toHaveBeenCalledWith({
      scenarioId: 'notebooks-journeys',
      seed: 301,
      checksAttempted: 2,
    })
  })

  it('supports keyboard-only reordering with Move up, Move down, and rank select, plus reset and reseed', async () => {
    const user = userEvent.setup()
    let seed = 400
    render(
      <JourneysPlayer
        scenario={INKWELL_NOTEBOOKS_JOURNEYS}
        newSeed={() => {
          seed += 1
          return seed
        }}
      />
    )

    const list = screen.getByRole('list', {
      name: 'User journeys ranked by customer importance',
    })
    const initialTitles = () =>
      within(list)
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent)

    expect(initialTitles()).toEqual([
      'Upgrade or renew a subscription',
      'Search across your notebooks',
      'Export a full account backup',
      'Write and save a document',
    ])

    // Keyboard-operate Move up on the last item.
    const moveUpSave = screen.getByRole('button', { name: 'Move Write and save a document up' })
    moveUpSave.focus()
    await user.keyboard('{Enter}')
    expect(initialTitles()).toEqual([
      'Upgrade or renew a subscription',
      'Search across your notebooks',
      'Write and save a document',
      'Export a full account backup',
    ])

    // Keyboard-operate Move down on the first item.
    const moveDownCheckout = screen.getByRole('button', {
      name: 'Move Upgrade or renew a subscription down',
    })
    moveDownCheckout.focus()
    await user.keyboard('{Enter}')
    expect(initialTitles()).toEqual([
      'Search across your notebooks',
      'Upgrade or renew a subscription',
      'Write and save a document',
      'Export a full account backup',
    ])

    // Reseed and restore original order.
    await user.click(screen.getByRole('button', { name: 'Shuffle order' }))
    expect(screen.getByRole('button', { name: 'Original order' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Original order' }))
    expect(screen.queryByRole('button', { name: 'Original order' })).not.toBeInTheDocument()

    // Pick one and reset.
    await user.click(
      screen.getByRole('radio', { name: /Share of save requests that succeed within 1 second/ })
    )
    await user.click(screen.getByRole('button', { name: 'Start over' }))
    expect(
      screen.getByRole('radio', { name: /Share of save requests that succeed within 1 second/ })
    ).not.toBeChecked()
  })

  it('has no axe accessibility violations before check, after misses, and after goal completion', async () => {
    const user = userEvent.setup()
    render(<JourneysPlayer scenario={INKWELL_NOTEBOOKS_JOURNEYS} />)

    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('radio', { name: /Average CPU usage/ }))
    await user.click(screen.getByRole('radio', { name: /Number of times a billing copy restarts/ }))
    await user.click(screen.getByRole('radio', { name: /Mean \(average\) response time/ }))
    await user.click(screen.getByRole('radio', { name: /Days since the last full data-center/ }))
    await user.click(screen.getByRole('button', { name: 'Check my choices' }))

    expect(await axeViolations()).toEqual([])

    await user.selectOptions(screen.getByLabelText('Rank for Write and save a document'), '1')
    await user.click(screen.getByRole('radio', { name: /Share of save requests that succeed/ }))
    await user.click(screen.getByRole('radio', { name: /Share of checkout attempts that finish/ }))
    await user.click(screen.getByRole('radio', { name: /Share of search queries that return/ }))
    await user.click(screen.getByRole('radio', { name: /Share of requested backups that deliver/ }))
    await user.click(screen.getByRole('button', { name: 'Check my choices' }))

    expect(await axeViolations()).toEqual([])
  }, 30_000)
})
