import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  CHECKOUT_FAST_AND_SLOW,
  CHECKOUT_FLAPPY_BLIP,
  CHECKOUT_QUIET_PERIOD,
  PUBLISH_ALERT_TUNING,
} from '@sra/engine/burnrate/scenarios'
import { axeViolations } from '../../test/axe'
import { BurnRateProgression } from './BurnRateProgression'
import { BurnRateSimulator } from './BurnRateSimulator'

afterEach(() => {
  vi.useRealTimers()
})

describe('BurnRateSimulator', () => {
  it('plays the fast-and-slow scenario to its goal state by adding a multi-window rule', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<BurnRateSimulator scenario={CHECKOUT_FAST_AND_SLOW} onGoalMet={onGoalMet} />)

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Catch both the fast outage and the slow burn',
      })
    ).toBeVisible()
    expect(screen.getByText('In progress')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(screen.getByLabelText('Day 30 of 30')).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(/Missed 1 of 2/)
    expect(onGoalMet).not.toHaveBeenCalled()

    const scorecardTable = screen.getByRole('table', {
      name: /Incident detection scorecard/,
    })
    expect(
      within(scorecardTable).getByRole('row', {
        name: /Primary database failover outage.*Caught on time/,
      })
    ).toBeVisible()
    expect(
      within(scorecardTable).getByRole('row', { name: /Payment worker slow error burn.*Missed/ })
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Add alert rule' }))
    const rule2Fieldset = screen.getByRole('group', { name: 'Alert rule 2' })
    await user.selectOptions(within(rule2Fieldset).getByLabelText('Long window'), '360')
    await user.selectOptions(within(rule2Fieldset).getByLabelText('Short window'), '30')
    fireEvent.change(within(rule2Fieldset).getByLabelText('Burn-rate threshold (×)'), {
      target: { value: '6' },
    })

    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Goal met:/)
    expect(screen.getByText('Goal met')).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledWith({
      scenarioId: 'checkout-fast-and-slow',
      seed: 301,
      checksAttempted: 2,
    })

    const timelineImg = screen.getByRole('img', {
      name: /2 pages fired \(2 caught, 0 noise\)/,
    })
    expect(timelineImg).toBeVisible()

    await user.click(screen.getByText(/Fired pages log \(2 pages through day 30\)/))
    const pagesTable = screen.getByRole('table', { name: /Fired pages through day 30/ })
    expect(within(pagesTable).getByRole('row', { name: /#1.*Day 5, 14:05/ })).toBeVisible()
    expect(within(pagesTable).getByRole('row', { name: /#2.*Day 19, 09:05/ })).toBeVisible()
  })

  it('tunes away flappy-blip noise to reach the goal on the flappy blip scenario', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<BurnRateSimulator scenario={CHECKOUT_FLAPPY_BLIP} onGoalMet={onGoalMet} />)

    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(screen.getByRole('status')).toHaveTextContent(/4 noise pages fired/)

    const ruleGroup = screen.getByRole('group', { name: 'Naive 5-minute alert' })
    await user.selectOptions(within(ruleGroup).getByLabelText('Long window'), '60')
    await user.selectOptions(within(ruleGroup).getByLabelText('Short window'), '5')

    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Goal met:.*1 page \(0 noise\)/)
    expect(onGoalMet).toHaveBeenCalledTimes(1)
  })

  it('silences false alarms on the quiet period without disarming the pager', async () => {
    const user = userEvent.setup()
    render(<BurnRateSimulator scenario={CHECKOUT_QUIET_PERIOD} />)

    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(screen.getByRole('status')).toHaveTextContent(/noise pages fired/)

    const ruleGroup = screen.getByRole('group', { name: 'Overly sensitive 5-minute alert' })
    const enableBox = within(ruleGroup).getByRole('checkbox', { name: 'Enabled' })
    await user.click(enableBox)
    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Enable a rule/)

    await user.click(enableBox)
    await user.selectOptions(within(ruleGroup).getByLabelText('Long window'), '60')
    await user.selectOptions(within(ruleGroup).getByLabelText('Short window'), '5')
    const thresholdInput = within(ruleGroup).getByLabelText('Burn-rate threshold (×)')
    fireEvent.change(thresholdInput, { target: { value: '14.4' } })

    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Goal met:.*0 pages \(0 noise\)/)
  })

  it('supports stepping, scrubbing, play/pause timer, rule removal/reset, and reseeding', async () => {
    const user = userEvent.setup()
    let nextSeed = 400
    render(
      <BurnRateSimulator
        scenario={CHECKOUT_FLAPPY_BLIP}
        newSeed={() => {
          nextSeed += 1
          return nextSeed
        }}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Next day' }))
    expect(screen.getByLabelText('Day 1 of 14')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Replay full period' }))
    expect(screen.getByLabelText('Day 14 of 14')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(screen.getByLabelText('Day 13 of 14')).toBeVisible()

    fireEvent.change(screen.getByLabelText('Day 13 of 14'), { target: { value: '6' } })
    expect(screen.getByLabelText('Day 6 of 14')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Reset replay' }))
    expect(screen.getByLabelText('Day 0 of 14')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Remove Naive 5-minute alert' }))
    expect(screen.getByText(/No alert rules configured/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Reset rules' }))
    expect(screen.getByRole('group', { name: 'Naive 5-minute alert' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'New period' }))
    expect(screen.getByRole('button', { name: 'Original period' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Original period' }))
    expect(screen.queryByRole('button', { name: 'Original period' })).not.toBeInTheDocument()
  })

  it('plays and pauses the animated day-by-day replay timer cleanly', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))

    render(<BurnRateSimulator scenario={CHECKOUT_FLAPPY_BLIP} stepIntervalMs={100} />)

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible()

    act(() => {
      vi.advanceTimersByTime(350)
    })
    expect(screen.getByLabelText('Day 3 of 14')).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByRole('button', { name: 'Play' })).toBeVisible()

    act(() => {
      vi.advanceTimersByTime(400)
    })
    expect(screen.getByLabelText('Day 3 of 14')).toBeVisible()
  })

  it('is keyboard operable and has zero axe accessibility violations across states', async () => {
    const user = userEvent.setup()
    render(<BurnRateSimulator scenario={CHECKOUT_FAST_AND_SLOW} />)

    expect(await axeViolations()).toEqual([])

    const replayBtn = screen.getByRole('button', { name: 'Replay full period' })
    replayBtn.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByLabelText('Day 30 of 30')).toBeVisible()

    await user.click(screen.getByText(/Fired pages log/))
    expect(await axeViolations()).toEqual([])

    const addBtn = screen.getByRole('button', { name: 'Add alert rule' })
    addBtn.focus()
    await user.keyboard('{Enter}')

    const rule2 = screen.getByRole('group', { name: 'Alert rule 2' })
    await user.selectOptions(within(rule2).getByLabelText('Long window'), '360')
    await user.selectOptions(within(rule2).getByLabelText('Short window'), '30')
    fireEvent.change(within(rule2).getByLabelText('Burn-rate threshold (×)'), {
      target: { value: '6' },
    })

    const checkBtn = screen.getByRole('button', { name: 'Replay & check goal' })
    checkBtn.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByText('Goal met')).toBeVisible()

    expect(await axeViolations()).toEqual([])
  })
})

describe('BurnRateProgression', () => {
  it('walks through all three Inkwell Publish steps cleanly with zero axe violations', async () => {
    const user = userEvent.setup()
    render(<BurnRateProgression set={PUBLISH_ALERT_TUNING} />)

    expect(screen.getByText('0 of 3 steps complete.')).toBeVisible()
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: /Step 1: Why a raw error-rate threshold fails/,
      })
    ).toBeVisible()
    expect(await axeViolations()).toEqual([])

    // Step 1: replay naive 5m rule -> 3 noise pages; widen to 1h @ 14.4x -> step 1 solved.
    const checkGoal = () => within(screen.getByRole('region', { name: 'Check goal' }))
    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(checkGoal().getByRole('status')).toHaveTextContent(/3 noise pages fired/)

    const step1Rule = screen.getByRole('group', { name: 'Error rate > 2% (5 min)' })
    await user.selectOptions(within(step1Rule).getByLabelText('Long window'), '60')
    fireEvent.change(within(step1Rule).getByLabelText('Burn-rate threshold (×)'), {
      target: { value: '14.4' },
    })
    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(screen.getByText('1 of 3 steps complete.')).toBeVisible()
    expect(screen.getByRole('region', { name: 'Step takeaway' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Next step: One burn-rate window' }))
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: /Step 2: Why one burn-rate window is not enough/,
      })
    ).toBeVisible()

    // Step 2: replay single 1h window -> fails reset lag; add 5m short window -> step 2 solved.
    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(checkGoal().getByRole('status')).toHaveTextContent(/Slow reset on:/)

    const step2Rule = screen.getByRole('group', { name: 'Single-window fast burn (1 hr @ 14.4×)' })
    await user.selectOptions(within(step2Rule).getByLabelText('Short window'), '5')
    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))
    expect(screen.getByText('2 of 3 steps complete.')).toBeVisible()

    await user.click(
      screen.getByRole('button', { name: 'Next step: Multi-window, multi-burn-rate' })
    )
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: /Step 3: Multi-window, multi-burn-rate alerting/,
      })
    ).toBeVisible()

    // Step 3: add 6h / 30m @ 6x -> all 3 steps complete.
    await user.click(screen.getByRole('button', { name: 'Add alert rule' }))
    const rule2 = screen.getByRole('group', { name: 'Alert rule 2' })
    await user.selectOptions(within(rule2).getByLabelText('Long window'), '360')
    await user.selectOptions(within(rule2).getByLabelText('Short window'), '30')
    fireEvent.change(within(rule2).getByLabelText('Burn-rate threshold (×)'), {
      target: { value: '6' },
    })
    await user.click(screen.getByRole('button', { name: 'Replay & check goal' }))

    expect(
      screen.getByText('All 3 steps complete. Write down your alert rules in the Keep below.')
    ).toBeVisible()
    expect(await axeViolations()).toEqual([])
  })
})
