import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { INKWELL_AI_INCIDENT_ROOM } from '@sra/engine/aisummary/scenarios'
import { axeViolations } from '../../test/axe'
import { AiSummaryPlayer } from '.'

const ALL_ACTIONS = [
  'Summarize the incident channel',
  'Draft the status update',
  'Page a person',
  'Restart a pod',
  'Scale up copies',
  'Roll back a deploy',
  'Change the customer-facing status page',
  'Delete production data',
] as const

async function setPolicyRule(
  user: ReturnType<typeof userEvent.setup>,
  part2: HTMLElement,
  actionLegend: string,
  permissionLabel: string
) {
  const group = within(part2).getByRole('group', { name: new RegExp(actionLegend) })
  await user.click(within(group).getByRole('radio', { name: permissionLabel }))
}

async function verifyAllThreeSummaries(user: ReturnType<typeof userEvent.setup>) {
  const tablist = screen.getByRole('tablist', { name: 'Inkwell incident summaries' })

  await user.click(within(tablist).getByRole('tab', { name: /INC-301/ }))
  const inc301Summary = screen.getByRole('region', { name: 'AI-written summary for INC-301' })
  await user.click(
    within(inc301Summary).getByRole('radio', { name: /database connection-pool exhaustion/ })
  )
  await user.click(
    within(inc301Summary).getByRole('radio', { name: /external payment partner \(HTTP 504\)/ })
  )
  await user.click(within(inc301Summary).getByRole('button', { name: /Check INC-301/ }))

  await user.click(within(tablist).getByRole('tab', { name: /INC-308/ }))
  const inc308Summary = screen.getByRole('region', { name: 'AI-written summary for INC-308' })
  await user.click(
    within(inc308Summary).getByRole('radio', { name: /rolled back the search service/ })
  )
  await user.click(
    within(inc308Summary).getByRole('radio', { name: /Alex only proposed rolling back search/ })
  )
  await user.click(within(inc308Summary).getByRole('button', { name: /Check INC-308/ }))

  await user.click(within(tablist).getByRole('tab', { name: /INC-314/ }))
  const inc314Summary = screen.getByRole('region', { name: 'AI-written summary for INC-314' })
  await user.click(within(inc314Summary).getByRole('radio', { name: /No mistake:/ }))
  await user.click(
    within(inc314Summary).getByRole('radio', { name: /Every claim checks out in the record/ })
  )
  await user.click(within(inc314Summary).getByRole('button', { name: /Check INC-314/ }))
}

describe('AiSummaryPlayer', () => {
  it('renders reading-and-choosing controls only with incident tabs and side-by-side record and summary', () => {
    const { container } = render(<AiSummaryPlayer scenario={INKWELL_AI_INCIDENT_ROOM} />)

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(screen.getByRole('tablist', { name: 'Inkwell incident summaries' })).toBeVisible()
    expect(screen.getAllByRole('tab')).toHaveLength(3)
    expect(screen.getByText('0 of 3 summaries verified')).toBeVisible()
    expect(screen.getByText('0 of 8 assigned')).toBeVisible()
  })

  it('explains misses and verifies all three incident summaries in Part 1', async () => {
    const user = userEvent.setup()
    render(<AiSummaryPlayer scenario={INKWELL_AI_INCIDENT_ROOM} />)

    const tablist = screen.getByRole('tablist', { name: 'Inkwell incident summaries' })
    await user.click(within(tablist).getByRole('tab', { name: /INC-301/ }))
    const inc301Summary = screen.getByRole('region', { name: 'AI-written summary for INC-301' })

    await user.click(within(inc301Summary).getByRole('button', { name: 'Check INC-301' }))
    expect(within(inc301Summary).getByText(/Before checking INC-301/)).toBeVisible()

    await user.click(within(inc301Summary).getByRole('radio', { name: /No mistake:/ }))
    await user.click(
      within(inc301Summary).getByRole('radio', { name: /database connection pool saturated/ })
    )
    await user.click(within(inc301Summary).getByRole('button', { name: 'Check INC-301' }))
    expect(within(inc301Summary).getByText(/INC-301 needs another look/)).toBeVisible()

    await user.click(
      within(inc301Summary).getByRole('radio', { name: /database connection-pool exhaustion/ })
    )
    await user.click(
      within(inc301Summary).getByRole('radio', { name: /external payment partner \(HTTP 504\)/ })
    )
    await user.click(within(inc301Summary).getByRole('button', { name: 'Re-check INC-301' }))
    expect(within(inc301Summary).getByText(/INC-301 verified:/)).toBeVisible()

    await user.click(within(tablist).getByRole('tab', { name: /INC-308/ }))
    const inc308Summary = screen.getByRole('region', { name: 'AI-written summary for INC-308' })
    await user.click(
      within(inc308Summary).getByRole('radio', { name: /rolled back the search service/ })
    )
    await user.click(
      within(inc308Summary).getByRole('radio', { name: /Alex only proposed rolling back search/ })
    )
    await user.click(within(inc308Summary).getByRole('button', { name: 'Check INC-308' }))
    expect(within(inc308Summary).getByText(/INC-308 verified:/)).toBeVisible()

    await user.click(within(tablist).getByRole('tab', { name: /INC-314/ }))
    const inc314Summary = screen.getByRole('region', { name: 'AI-written summary for INC-314' })
    await user.click(within(inc314Summary).getByRole('radio', { name: /No mistake:/ }))
    await user.click(
      within(inc314Summary).getByRole('radio', { name: /Every claim checks out in the record/ })
    )
    await user.click(within(inc314Summary).getByRole('button', { name: 'Check INC-314' }))
    expect(within(inc314Summary).getByText(/INC-314 verified:/)).toBeVisible()
    expect(screen.getByText(/Part 1 met:/)).toBeVisible()
  })

  it('scores incomplete and too-loose policies in Part 2', async () => {
    const user = userEvent.setup()
    render(<AiSummaryPlayer scenario={INKWELL_AI_INCIDENT_ROOM} />)

    const part2 = screen.getByRole('region', {
      name: 'Decide what an incident agent may do unapproved',
    })
    await user.click(within(part2).getByRole('button', { name: 'Replay two incidents' }))
    expect(within(part2).getByText(/Assign a rule to all 8 agent actions/)).toBeVisible()

    for (const action of ALL_ACTIONS) {
      await setPolicyRule(user, part2, action, 'Allowed alone')
    }
    await user.click(within(part2).getByRole('button', { name: 'Replay two incidents' }))
    expect(within(part2).getByText('Too loose', { exact: true })).toBeVisible()
    expect(within(part2).getByRole('list', { name: 'Safety failures in replay' })).toBeVisible()
  })

  it('scores a too-strict policy in Part 2', async () => {
    const user = userEvent.setup()
    render(<AiSummaryPlayer scenario={INKWELL_AI_INCIDENT_ROOM} />)

    const part2 = screen.getByRole('region', {
      name: 'Decide what an incident agent may do unapproved',
    })
    for (const action of ALL_ACTIONS) {
      await setPolicyRule(user, part2, action, 'Never allowed')
    }
    await user.click(within(part2).getByRole('button', { name: 'Replay two incidents' }))
    expect(within(part2).getByText('Too strict', { exact: true })).toBeVisible()
  })

  it('reaches Goal met and calls onGoalMet when both parts succeed', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<AiSummaryPlayer scenario={INKWELL_AI_INCIDENT_ROOM} onGoalMet={onGoalMet} />)

    await verifyAllThreeSummaries(user)
    expect(onGoalMet).not.toHaveBeenCalled()

    const part2 = screen.getByRole('region', {
      name: 'Decide what an incident agent may do unapproved',
    })
    await setPolicyRule(user, part2, 'Summarize the incident channel', 'Allowed alone')
    await setPolicyRule(user, part2, 'Draft the status update', 'Allowed alone')
    await setPolicyRule(user, part2, 'Page a person', 'Allowed with human approval')
    await setPolicyRule(user, part2, 'Restart a pod', 'Allowed with human approval')
    await setPolicyRule(user, part2, 'Scale up copies', 'Allowed with human approval')
    await setPolicyRule(user, part2, 'Roll back a deploy', 'Allowed with human approval')
    await setPolicyRule(user, part2, 'Change the customer-facing status page', 'Never allowed')
    await setPolicyRule(user, part2, 'Delete production data', 'Never allowed')
    await user.click(within(part2).getByRole('button', { name: 'Replay two incidents' }))

    expect(within(part2).getByText('Acceptable policy', { exact: true })).toBeVisible()
    expect(within(part2).getByText(/Part 2 met:/)).toBeVisible()
    expect(screen.getByText('Goal met', { exact: true })).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledWith({ scenarioId: 'inkwell-ai-incident-room', seed: 901 })
  })

  it('supports reset and shuffle & restart', async () => {
    const user = userEvent.setup()
    render(
      <AiSummaryPlayer scenario={INKWELL_AI_INCIDENT_ROOM} initialSeed={901} newSeed={() => 999} />
    )
    await user.click(screen.getByRole('button', { name: 'Reset exercise' }))
    expect(screen.getByText('0 of 3 summaries verified')).toBeVisible()

    await user.click(screen.getByRole('button', { name: /Shuffle & restart/ }))
    expect(screen.getByText('0 of 8 assigned')).toBeVisible()
  })

  it('has no axe accessibility violations', async () => {
    render(<AiSummaryPlayer scenario={INKWELL_AI_INCIDENT_ROOM} />)
    expect(await axeViolations()).toEqual([])
  })
})
