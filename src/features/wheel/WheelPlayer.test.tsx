import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  BILLING_RENEWAL_FREEZE,
  NOTEBOOKS_EXPORT_OUTAGE,
  SEARCH_TIMEOUT_STORM,
  WHEEL_SCENARIOS,
} from '@sra/engine/wheel/scenarios'
import { axeViolations } from '../../test/axe'
import { WheelPlayer } from './WheelPlayer'

afterEach(() => {
  vi.useRealTimers()
})

describe('WheelPlayer', () => {
  it('plays an incident to its goal state using pause and one hint, with zero text inputs', () => {
    vi.useFakeTimers({ now: new Date('2026-05-12T10:14:00Z') })
    const onGoalMet = vi.fn()

    const { container } = render(
      <WheelPlayer
        scenarios={WHEEL_SCENARIOS}
        tickMs={1000}
        simMsPerTick={1000}
        onGoalMet={onGoalMet}
      />
    )

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(
      screen.getByRole('heading', { level: 2, name: 'The Tuesday search timeout storm' })
    ).toBeVisible()

    // Pick Operations lead and start the incident.
    fireEvent.click(screen.getByRole('radio', { name: /Operations lead/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Start incident' }))

    expect(screen.getByTestId('wheel-clock')).toHaveTextContent('Elapsed: 0s')
    expect(screen.getByRole('article', { name: /Page: search/ })).toBeVisible()
    expect(screen.getByRole('article', { name: /Metric: Search golden signals/ })).toBeVisible()

    // Let simulated time advance by 5 seconds.
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByTestId('wheel-clock')).toHaveTextContent('Elapsed: 5s')

    // Pause: clock stops and actions are disabled while paused.
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Incident paused\./)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Take action' })).toBeDisabled()

    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.getByTestId('wheel-clock')).toHaveTextContent('Elapsed: 5s')
    expect(screen.queryByRole('list', { name: 'Revealed hints' })).not.toBeInTheDocument()

    // Request one hint while paused (does not advance clock).
    fireEvent.click(screen.getByRole('button', { name: /Request hint \(-5 pts\)/ }))
    const revealedHints = screen.getByRole('list', { name: 'Revealed hints' })
    expect(within(revealedHints).getAllByRole('listitem')).toHaveLength(1)
    expect(revealedHints).toHaveTextContent('Requested')
    expect(screen.getByTestId('wheel-clock')).toHaveTextContent('Elapsed: 5s')

    // Resume and play through detect -> mitigate -> explain.
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(
      screen.getByRole('radio', { name: /Check the search@3\.2\.1 deploy diff and ask Morgan/ })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Take action' }))

    // New situation heading appears and clock advanced by 2 minutes.
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: /Cache miss storm confirmed; pick a mitigation/,
      })
    ).toBeVisible()
    expect(screen.getByTestId('wheel-clock')).toHaveTextContent('Elapsed: 2m 5s')

    fireEvent.click(
      screen.getByRole('radio', { name: /Roll back search@3\.2\.1 to 3\.2\.0 through GitNub/ })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Take action' }))

    expect(
      screen.getByRole('heading', { level: 3, name: /Search is green; explain the causal chain/ })
    ).toBeVisible()

    fireEvent.click(screen.getByRole('radio', { name: /Explain the causal chain blamelessly/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Take action' }))

    // End-of-incident summary confirms goal met, 1 hint used, and self-only scorecard.
    const summary = screen.getByRole('region', { name: 'Incident summary' })
    expect(summary).toHaveTextContent('Goal met: mitigated and explained')
    expect(summary).toHaveTextContent('Search recovered and the causal chain is clear')
    expect(summary).toHaveTextContent('Your first run of this incident as Operations lead.')

    const scorecard = within(summary).getByRole('region', { name: 'Scorecard' })
    expect(scorecard).toHaveTextContent('Time to detect')
    expect(scorecard).toHaveTextContent('Time to mitigate')
    expect(scorecard).toHaveTextContent('Time to explain')
    expect(scorecard).toHaveTextContent('Hints used')
    expect(scorecard).toHaveTextContent('Culture points')
    expect(scorecard).toHaveTextContent('+20')
    expect(within(scorecard).queryByText('Your last run')).not.toBeInTheDocument()

    expect(onGoalMet).toHaveBeenCalledTimes(1)
    expect(onGoalMet).toHaveBeenCalledWith(
      expect.objectContaining({
        scenarioId: 'search-timeout-storm',
        role: 'ops',
        seed: 401,
        score: expect.objectContaining({
          hintsUsed: 1,
          hintPenalty: 5,
          goalMet: true,
        }),
      })
    )
  })

  it('auto-releases timed hints on elapsed simulated time and reveals the next step on the final rung', () => {
    vi.useFakeTimers({ now: new Date('2026-05-12T10:14:00Z') })

    render(
      <WheelPlayer
        scenarios={[SEARCH_TIMEOUT_STORM]}
        initialRole="comms"
        tickMs={1000}
        simMsPerTick={15_000}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start incident' }))
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: /Support reports surge and Sales asks to blame Wi-Fi/,
      })
    ).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(
      /Started The Tuesday search timeout storm as Communications lead\./
    )

    // 3 ticks * 15s = 45s -> first timed hint unlocks.
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    let hints = within(screen.getByRole('list', { name: 'Revealed hints' })).getAllByRole(
      'listitem'
    )
    expect(hints).toHaveLength(1)
    expect(hints[0]).toHaveTextContent('Timed')

    // Advance past 150s -> all 3 hints unlock and final hint names the recommended action.
    act(() => {
      vi.advanceTimersByTime(8000)
    })
    hints = within(screen.getByRole('list', { name: 'Revealed hints' })).getAllByRole('listitem')
    expect(hints).toHaveLength(3)
    expect(hints[2]).toHaveTextContent(/Recommended action: Join #inc-14-search-timeouts/)
    expect(screen.queryByRole('button', { name: /Request hint/ })).not.toBeInTheDocument()
  })

  it('compares replays only against earlier runs of the same role and supports switching roles and incidents', async () => {
    const user = userEvent.setup()
    let seed = 500
    render(
      <WheelPlayer
        scenarios={WHEEL_SCENARIOS}
        tickMs={0}
        newSeed={() => {
          seed += 1
          return seed
        }}
      />
    )

    // Switch to Billing incident as Customer liaison and finish without explaining (goal not met).
    await user.click(
      screen.getByRole('button', { name: /2\. The Thursday billing renewal freeze/ })
    )
    await user.click(screen.getByRole('radio', { name: /Customer liaison/ }))
    await user.click(screen.getByRole('button', { name: 'Start incident' }))

    await user.click(screen.getByRole('radio', { name: /Escalate Oakridge/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(
      screen.getByRole('radio', { name: /Activate the 48-hour renewal grace window/ })
    )
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(screen.getByRole('radio', { name: /Close the ticket with "All fixed/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))

    expect(screen.getByText('Goal not yet met: mitigation needs an explanation')).toBeVisible()

    // Replay with new order and complete both mitigation and explanation.
    await user.click(screen.getByRole('button', { name: 'Play with new order' }))
    await user.click(screen.getByRole('radio', { name: /Escalate Oakridge/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(
      screen.getByRole('radio', { name: /Activate the 48-hour renewal grace window/ })
    )
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(
      screen.getByRole('radio', { name: /Send Oakridge a clear, blameless summary/ })
    )
    await user.click(screen.getByRole('button', { name: 'Take action' }))

    const summary = screen.getByRole('region', { name: 'Incident summary' })
    expect(summary).toHaveTextContent('Goal met: mitigated and explained')
    expect(summary).toHaveTextContent('Your last run')
    expect(summary).toHaveTextContent('Your best')
    expect(summary).toHaveTextContent('Higher than last time')

    // Switch role to Incident commander on the same incident.
    await user.click(screen.getByRole('button', { name: 'Try another role' }))
    await user.click(screen.getByRole('radio', { name: /Incident commander/ }))
    await user.click(screen.getByRole('button', { name: 'Start incident' }))
    expect(
      screen.getByRole('heading', { level: 3, name: /SEV-1 billing escalation opens/ })
    ).toBeVisible()
  })

  it('passes axe accessibility checks across briefing, active, paused, hint, and summary states', async () => {
    const user = userEvent.setup()
    render(<WheelPlayer scenarios={[BILLING_RENEWAL_FREEZE]} tickMs={0} />)

    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Start incident' }))
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Pause' }))
    await user.click(screen.getByRole('button', { name: /Request hint/ }))
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Resume' }))
    await user.click(screen.getByRole('radio', { name: /Assign clear roles/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(screen.getByRole('radio', { name: /Direct Kai to switch PayBridge/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(screen.getByRole('radio', { name: /Summarize the causal chain blamelessly/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    expect(await axeViolations()).toEqual([])
  })

  it('supports keyboard-only operation for role picking, pausing, hints, and choosing actions', async () => {
    const user = userEvent.setup()
    render(<WheelPlayer scenarios={[SEARCH_TIMEOUT_STORM]} tickMs={0} />)

    const startButton = screen.getByRole('button', { name: 'Start incident' })
    startButton.focus()
    await user.keyboard('{Enter}')

    const pauseButton = screen.getByRole('button', { name: 'Pause' })
    pauseButton.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveAttribute('aria-pressed', 'true')

    const resumeButton = screen.getByRole('button', { name: 'Resume' })
    resumeButton.focus()
    await user.keyboard('{Enter}')

    const firstChoice = screen.getByRole('radio', {
      name: /Check the search@3\.2\.1 deploy diff and ask Morgan/,
    })
    firstChoice.focus()
    await user.keyboard(' ')
    expect(firstChoice).toBeChecked()

    const takeAction = screen.getByRole('button', { name: 'Take action' })
    takeAction.focus()
    await user.keyboard('{Enter}')
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: /Cache miss storm confirmed; pick a mitigation/,
      })
    ).toBeVisible()
  })

  it('offers the second role on a two-role incident after reaching goal in the first role', async () => {
    const user = userEvent.setup()
    render(<WheelPlayer scenarios={[NOTEBOOKS_EXPORT_OUTAGE]} tickMs={0} />)

    await user.click(screen.getByRole('button', { name: 'Start incident' }))
    await user.click(screen.getByRole('radio', { name: /Call SEV-2 from customer impact/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(
      screen.getByRole('radio', { name: /Route the VP’s question and tab-closing hazard/ })
    )
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(
      screen.getByRole('radio', { name: /Send schools plain-English guidance: stored notebooks/ })
    )
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(
      screen.getByRole('radio', { name: /Send a blameless summary: shared export capacity/ })
    )
    await user.click(screen.getByRole('button', { name: 'Take action' }))

    expect(screen.getByText('1 of 2 roles complete')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Play as Communications lead' }))

    await user.click(screen.getByRole('radio', { name: /Confirm SEV-2 customer scope/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(screen.getByRole('radio', { name: /Brief the VP with verified SEV-2 scope/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(screen.getByRole('radio', { name: /Publish clear Degraded update/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))
    await user.click(screen.getByRole('radio', { name: /Publish a blameless Resolved update/ }))
    await user.click(screen.getByRole('button', { name: 'Take action' }))

    expect(screen.getByText('All 2 roles complete')).toBeVisible()
    expect(await axeViolations()).toEqual([])
  })
})
