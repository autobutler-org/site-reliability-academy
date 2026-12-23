import { render, screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { INKWELL_PUBLISH_SLI_SPECS } from '@sra/engine/journeys/scenarios'
import { axeViolations } from '../../test/axe'
import { SliSpecPlayer } from './SliSpecPlayer'

const PAGE = 'A reader opens a published page'
const EDITOR = 'A writer opens the editor and starts typing'
const FEED = 'A subscriber’s feed shows the newest posts'
const EARNINGS = 'A writer checks this month’s earnings'

const ANSWERS: readonly (readonly [string, RegExp, RegExp, RegExp])[] = [
  [PAGE, /^Availability/, /^Request-based/, /^Load balancer/],
  [EDITOR, /^Latency/, /^Request-based/, /^Client/],
  [FEED, /^Freshness/, /^Request-based/, /^Server/],
  [EARNINGS, /^Correctness/, /^Window-based/, /^Synthetic probe/],
]

const journey = (title: string) => within(screen.getByRole('region', { name: title }))

async function specify(user: UserEvent, title: string, choices: readonly RegExp[]) {
  for (const name of choices) await user.click(journey(title).getByRole('radio', { name }))
}

async function specifyAll(user: UserEvent) {
  for (const [title, ...choices] of ANSWERS) await specify(user, title, choices)
}

describe('SliSpecPlayer', () => {
  it('shows each journey with last month’s failures, and waits for all twelve choices', async () => {
    const user = userEvent.setup()
    const { container } = render(<SliSpecPlayer scenario={INKWELL_PUBLISH_SLI_SPECS} />)

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(
      screen.getByRole('heading', { level: 2, name: 'SLI specifications for Inkwell Publish' })
    ).toBeVisible()
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    ).toEqual([PAGE, EARNINGS, FEED, EDITOR, 'Check your specifications'])
    expect(journey(PAGE).getByText('No healthy upstream')).toBeVisible()
    expect(journey(PAGE).getAllByRole('radio')).toHaveLength(10)
    expect(screen.queryByText(/Your measuring point/)).not.toBeInTheDocument()

    const check = screen.getByRole('button', { name: 'Check my specifications' })
    expect(check).toBeDisabled()
    expect(screen.getByText(/0 of 4 journeys are fully specified/)).toBeVisible()
    await specify(user, PAGE, [/^Availability/, /^Request-based/, /^Server/])
    expect(screen.getByText(/1 of 4 journeys are fully specified/)).toBeVisible()
    expect(check).toBeDisabled()
  })

  it('shows the failure a wrong measuring point missed, then reaches the goal', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<SliSpecPlayer scenario={INKWELL_PUBLISH_SLI_SPECS} onGoalMet={onGoalMet} />)

    await specifyAll(user)
    await specify(user, PAGE, [/^Server/])
    await specify(user, FEED, [/^Latency/])
    await user.click(screen.getByRole('button', { name: 'Check my specifications' }))

    expect(onGoalMet).not.toHaveBeenCalled()
    expect(screen.getByText('10 of 12')).toBeVisible()
    expect(screen.getByText(/Not yet:/)).toBeVisible()
    const failures = within(journey(PAGE).getByRole('list', { name: /Last month’s failures/ }))
    const [upstream, threads] = failures.getAllByRole('listitem')
    expect(within(upstream).getByText('Your measuring point missed it')).toBeVisible()
    expect(within(upstream).getByText(/No request reached/)).toBeVisible()
    expect(within(threads).getByText('Your measuring point saw it')).toBeVisible()
    expect(journey(PAGE).getByText(/their own error rate was a clean zero/)).toBeVisible()
    expect(journey(FEED).getByText(/What arrived late was the data/)).toBeVisible()
    expect(journey(PAGE).queryByText('SLI specification')).not.toBeInTheDocument()
    expect(journey(EDITOR).getByText('SLI specification')).toBeVisible()

    await specify(user, PAGE, [/^Load balancer/])
    expect(screen.getByText(/You changed a choice/)).toBeVisible()
    expect(journey(PAGE).queryByText(/Your measuring point/)).not.toBeInTheDocument()
    expect(journey(FEED).getByText(/What arrived late was the data/)).toBeVisible()
    await specify(user, FEED, [/^Freshness/])
    await user.click(screen.getByRole('button', { name: 'Check my specifications' }))

    expect(screen.getByText('Goal met')).toBeVisible()
    expect(screen.getByText('12 of 12')).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledExactlyOnceWith({
      scenarioId: 'publish-sli-specs',
      seed: 1185,
      checksAttempted: 2,
    })
    expect(
      journey(PAGE).getByText('The proportion of valid page requests served successfully.')
    ).toBeVisible()
    expect(journey(PAGE).getByText(/cannot count a request that never reaches it/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Check my specifications' }))
    expect(onGoalMet).toHaveBeenCalledTimes(1)
  })

  it('starts over, shuffles with a new seed, and returns to the original order', async () => {
    const user = userEvent.setup()
    render(
      <SliSpecPlayer scenario={INKWELL_PUBLISH_SLI_SPECS} initialSeed={1185} newSeed={() => 7} />
    )
    const startOver = screen.getByRole('button', { name: 'Start over' })
    expect(startOver).toBeDisabled()

    await specify(user, PAGE, [/^Availability/])
    await user.click(startOver)
    expect(journey(PAGE).getByRole('radio', { name: /^Availability/ })).not.toBeChecked()

    const headings = () =>
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    const original = headings()
    await user.click(screen.getByRole('button', { name: 'Shuffle order' }))
    expect(headings()).not.toEqual(original)
    await user.click(screen.getByRole('button', { name: 'Original order' }))
    expect(headings()).toEqual(original)
    expect(screen.queryByRole('button', { name: 'Original order' })).not.toBeInTheDocument()
  })

  it('has no axe violations before a check, after a miss, and at the goal', async () => {
    const user = userEvent.setup()
    render(<SliSpecPlayer scenario={INKWELL_PUBLISH_SLI_SPECS} />)
    expect(await axeViolations()).toEqual([])

    await specifyAll(user)
    await specify(user, EARNINGS, [/^Availability/, /^Request-based/, /^Server/])
    await user.click(screen.getByRole('button', { name: 'Check my specifications' }))
    expect(await axeViolations()).toEqual([])

    await specify(user, EARNINGS, [/^Correctness/, /^Window-based/, /^Synthetic probe/])
    await user.click(screen.getByRole('button', { name: 'Check my specifications' }))
    expect(screen.getByText('Goal met')).toBeVisible()
    expect(await axeViolations()).toEqual([])
  }, 30_000)
})
