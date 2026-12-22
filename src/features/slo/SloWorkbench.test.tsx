import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  CHECKOUT_BUDGET_RUNOUT,
  CHECKOUT_SLOW_DEGRADATION,
  CHECKOUT_TIGHTEST_TARGET,
  NOTEBOOKS_QUARTER_BUDGET,
} from '@sra/engine/slo/scenarios'
import { axeViolations } from '../../test/axe'
import { SloWorkbench } from './SloWorkbench'

afterEach(() => {
  vi.useRealTimers()
})

describe('SloWorkbench', () => {
  it('plays an exhaustion-day scenario through to its goal state without typing', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    const { container } = render(
      <SloWorkbench scenario={CHECKOUT_BUDGET_RUNOUT} onGoalMet={onGoalMet} />
    )

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(
      screen.getByRole('heading', { level: 2, name: 'When did the error budget run out?' })
    ).toBeVisible()
    expect(screen.getByText('In progress')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Check answer' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Next day' }))
    expect(screen.getByLabelText('Day 1 of 30')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Replay full month' }))
    expect(screen.getByLabelText('Day 30 of 30')).toBeVisible()
    expect(screen.getByText(/Budget breached · Ran out on day 25/)).toBeVisible()
    const incidents = screen.getByRole('list', { name: 'Incidents observed' })
    expect(within(incidents).getByText('Database failover stall')).toBeVisible()
    expect(within(incidents).getByText('Hard outage')).toBeVisible()
    expect(within(incidents).getByText('Cold pricing cache after release')).toBeVisible()
    expect(within(incidents).getByText('Slow degradation')).toBeVisible()
    expect(within(incidents).getByText('Payment gateway retry spike')).toBeVisible()
    expect(within(incidents).getByText('Traffic spike')).toBeVisible()

    const chart = screen.getByRole('img', { name: /Budget ran out on day 25/ })
    expect(chart).toBeVisible()

    await user.click(screen.getByText(/Daily error budget table \(30 days replayed\)/))
    const table = screen.getByRole('table', {
      name: /Daily Availability error budget at 99\.9%/,
    })
    expect(within(table).getByRole('row', { name: /^Day 25/ })).toBeVisible()

    const select = screen.getByLabelText('Day error budget ran out')
    await user.selectOptions(select, '10')
    await user.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Not yet:.*still left/)
    expect(onGoalMet).not.toHaveBeenCalled()

    await user.selectOptions(select, '25')
    await user.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Goal met:.*ran out on day 25/)
    expect(screen.getByText('Goal met')).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledWith({
      scenarioId: 'checkout-budget-runout',
      seed: 101,
      checksAttempted: 2,
    })
  })

  it('plays a tightest-target scenario through to its goal state', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<SloWorkbench scenario={CHECKOUT_TIGHTEST_TARGET} onGoalMet={onGoalMet} />)

    await user.click(screen.getByRole('button', { name: 'Replay full month' }))
    expect(screen.getByText(/Ran out on day 8/)).toBeVisible()

    const settingsRegion = screen.getByRole('region', { name: 'SLO settings' })
    await user.click(within(settingsRegion).getByRole('radio', { name: /^99\.8%/ }))
    expect(screen.getByText(/Within budget ·/)).toBeVisible()

    const checkRegion = screen.getByRole('region', { name: 'Check your answer' })
    await user.click(within(checkRegion).getByRole('radio', { name: '99.9%' }))
    await user.click(within(checkRegion).getByRole('button', { name: 'Check answer' }))
    expect(screen.getByRole('status')).toHaveTextContent(/ran out on day 25/)

    await user.click(within(checkRegion).getByRole('radio', { name: '99.5%' }))
    await user.click(within(checkRegion).getByRole('button', { name: 'Check answer' }))
    expect(screen.getByRole('status')).toHaveTextContent(/tighter target/)

    await user.click(within(checkRegion).getByRole('radio', { name: '99.8%' }))
    await user.click(within(checkRegion).getByRole('button', { name: 'Check answer' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Goal met:.*99\.8%/)
    expect(onGoalMet).toHaveBeenCalledTimes(1)
  })

  it('switches SLIs, loads goal settings, handles 100% target cleanly, and reseeds', async () => {
    const user = userEvent.setup()
    let seedCounter = 200
    render(
      <SloWorkbench
        scenario={CHECKOUT_SLOW_DEGRADATION}
        newSeed={() => {
          seedCounter += 1
          return seedCounter
        }}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Load goal SLI & target' }))
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: /Latency ≤ 300 ms at 99\.9%/,
      })
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Load goal SLI & target' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Replay full month' }))
    expect(screen.getByText(/Ran out on day 19/)).toBeVisible()

    const settingsRegion = screen.getByRole('region', { name: 'SLO settings' })
    await user.click(within(settingsRegion).getByRole('radio', { name: /^100%/ }))
    expect(screen.getByText(/Zero error budget \(100% target\)/)).toBeVisible()
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/)

    await user.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(screen.getByLabelText('Day 29 of 30')).toBeVisible()

    fireEvent.change(screen.getByLabelText('Day 29 of 30'), { target: { value: '12' } })
    expect(screen.getByLabelText('Day 12 of 30')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Reset replay' }))
    expect(screen.getByLabelText('Day 0 of 30')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'New month' }))
    expect(screen.getByRole('button', { name: 'Original month' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Original month' }))
    expect(screen.queryByRole('button', { name: 'Original month' })).not.toBeInTheDocument()
  })

  it('plays and pauses the replay timer cleanly', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))

    render(<SloWorkbench scenario={CHECKOUT_BUDGET_RUNOUT} stepIntervalMs={100} />)

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible()

    act(() => {
      vi.advanceTimersByTime(350)
    })
    expect(screen.getByLabelText('Day 3 of 30')).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByRole('button', { name: 'Play' })).toBeVisible()

    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(screen.getByLabelText('Day 3 of 30')).toBeVisible()
  })

  it('is operable with the keyboard alone', async () => {
    const user = userEvent.setup()
    render(<SloWorkbench scenario={CHECKOUT_TIGHTEST_TARGET} />)

    const settingsRegion = screen.getByRole('region', { name: 'SLO settings' })
    const availabilityRadio = within(settingsRegion).getByRole('radio', {
      name: /^Availability/,
    })
    availabilityRadio.focus()
    await user.keyboard('{ArrowDown}')
    expect(
      within(settingsRegion).getByRole('radio', { name: /^Latency under 300 ms/ })
    ).toBeChecked()

    await user.keyboard('{ArrowUp}')
    expect(availabilityRadio).toBeChecked()

    const replayAllButton = screen.getByRole('button', { name: 'Replay full month' })
    replayAllButton.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByLabelText('Day 30 of 30')).toBeVisible()
  })

  it('has no axe accessibility violations before replay, mid-replay, and after goal completion', async () => {
    const user = userEvent.setup()
    render(<SloWorkbench scenario={CHECKOUT_BUDGET_RUNOUT} />)

    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Replay full month' }))
    await user.click(screen.getByText(/Daily error budget table \(30 days replayed\)/))
    expect(await axeViolations()).toEqual([])

    await user.selectOptions(screen.getByLabelText('Day error budget ran out'), '25')
    await user.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(await axeViolations()).toEqual([])
  })

  it('plays a 90-day quarter with planned spends, deferral, and budget posture guidance', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    const { container } = render(
      <SloWorkbench scenario={NOTEBOOKS_QUARTER_BUDGET} onGoalMet={onGoalMet} />
    )

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(screen.getByText('Ready to spend')).toBeVisible()
    expect(screen.getByText(/Total 90-day budget/)).toBeVisible()

    // Scrub to day 15 (after launch): healthy budget.
    fireEvent.change(screen.getByLabelText('Day 0 of 90'), { target: { value: '15' } })
    expect(screen.getByText('Clear to ship')).toBeVisible()

    // Scrub to day 38 (after risky migration): caution posture.
    fireEvent.change(screen.getByLabelText('Day 15 of 90'), { target: { value: '38' } })
    expect(screen.getByText('Spend carefully')).toBeVisible()

    // Replay full quarter: accidental outage on day 64 overspends 99.9%.
    await user.click(screen.getByRole('button', { name: 'Replay full quarter' }))
    expect(screen.getByLabelText('Day 90 of 90')).toBeVisible()
    expect(screen.getByText(/Budget breached · Ran out on day 64/)).toBeVisible()
    expect(screen.getByText('Pause feature launches')).toBeVisible()
    expect(screen.getByText(/bad from planned spends/)).toBeVisible()
    expect(screen.getByText(/bad from unplanned incidents/)).toBeVisible()

    const events = screen.getByRole('list', { name: 'Events observed' })
    expect(within(events).getByText('Collaborative comments launch')).toBeVisible()
    expect(within(events).getByText('Live search-index migration')).toBeVisible()
    expect(within(events).getByText('Accidental bad config deploy')).toBeVisible()
    expect(within(events).getAllByText('Planned spend')).toHaveLength(2)

    // Deferring the risky migration keeps 99.9% within budget.
    const migrationCheckbox = screen.getByRole('checkbox', {
      name: /Live search-index migration/,
    })
    await user.click(migrationCheckbox)
    expect(screen.getByText(/Within budget ·/)).toBeVisible()
    expect(screen.getByText('Spend carefully')).toBeVisible()
    expect(screen.getByText(/1 currently deferred above/)).toBeVisible()

    // Restore planned spends via the goal card helper.
    await user.click(
      screen.getByRole('button', { name: 'Restore all planned spends & goal settings' })
    )
    expect(migrationCheckbox).toBeChecked()
    expect(screen.getByText(/Budget breached · Ran out on day 64/)).toBeVisible()

    // Switching target to 99.8% keeps the full quarter within budget.
    const settingsRegion = screen.getByRole('region', { name: 'SLO settings' })
    await user.click(within(settingsRegion).getByRole('radio', { name: /^99\.8%/ }))
    expect(screen.getByText(/Within budget ·/)).toBeVisible()

    // Check finding: 99.8% meets the goal.
    const checkRegion = screen.getByRole('region', { name: 'Check your answer' })
    await user.click(within(checkRegion).getByRole('radio', { name: '99.8%' }))
    await user.click(within(checkRegion).getByRole('button', { name: 'Check answer' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Goal met:.*99\.8%.*quarter/)
    expect(onGoalMet).toHaveBeenCalledTimes(1)

    expect(await axeViolations()).toEqual([])
  })
})
