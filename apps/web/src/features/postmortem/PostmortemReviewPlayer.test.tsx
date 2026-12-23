import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { INKWELL_EXPORT_REVIEW } from '@sra/engine/postmortem/scenarios'
import { axeViolations } from '../../test/axe'
import { PostmortemReviewPlayer } from './PostmortemReviewPlayer'

const BLAMING = [
  /Maplewood Unified kicked off a huge/,
  /On-call still had not noticed anything/,
  /because Kai Nakamura did not know how to cancel/,
  /Root cause: human error\. Sam Whitfield/,
]
const GOOD_REWRITES = [
  /a size the product allows/,
  /nothing measured whether saves succeeded/,
  /No runbook covered canceling queued exports/,
  /Trigger: a reviewed configuration change/,
]
const FACTORS = [
  /draw from one database pool of 120 connections/,
  /The export worker limit accepts any number/,
  /applies a configuration change to every region in the same sync/,
  /Nothing measures whether saves succeed/,
  /Lowering the limit does not release connections/,
]
const GOOD_ACTIONS = [
  /^Kai Nakamura: move export workers to their own pool of 24 connections/,
  /^Sam Whitfield: the config repository fails a worker limit/,
  /^Alex Chen: page on-call when live save success is below 99% for two minutes\. Done when/,
  /^Kai Nakamura: write the runbook page for canceling and re-queuing exports, with the commands/,
]
const GOLDEN_RANKS: readonly (readonly [string, string])[] = [
  ['Give exports their own capped pool', '1'],
  ['Page when saves fail', '2'],
  ['Check worker limits, and sync one region first', '3'],
  ['Runbook: cancel and re-queue exports', '4'],
]

const region = (name: string) => screen.getByRole('region', { name })
const factorsRegion = () => region('Separate contributing factors from a root cause')
const actionsRegion = () => region('Give every action item an owner, a date and a check')
const planRegion = () => region('Rank the action items and play what follows')

async function sharpen(user: ReturnType<typeof userEvent.setup>) {
  for (const pattern of GOOD_ACTIONS) {
    await user.click(within(actionsRegion()).getByRole('radio', { name: pattern }))
  }
  await user.click(within(actionsRegion()).getByRole('button', { name: 'Check action items' }))
}

describe('PostmortemReviewPlayer', () => {
  it('opens on the draft with nothing to type, the vague action items shown and the ranking locked', () => {
    const { container } = render(<PostmortemReviewPlayer scenario={INKWELL_EXPORT_REVIEW} />)

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'INC-204: from a first draft to a postmortem that changes something',
      })
    ).toBeVisible()
    const draft = screen.getByRole('article', { name: 'Postmortem INC-204' })
    expect(within(draft).getByText('Improve monitoring.')).toBeVisible()
    expect(within(draft).getByText('Be more careful with config changes.')).toBeVisible()
    expect(screen.getByText(/Find all 4 blaming sentences/)).toBeVisible()
    expect(within(planRegion()).getByText(/to unlock the ranking/)).toBeVisible()
    expect(within(planRegion()).queryByRole('list', { name: /ranked/ })).not.toBeInTheDocument()
    expect(within(planRegion()).getByRole('button', { name: 'Start over' })).toBeDisabled()
    expect(
      within(actionsRegion()).getByRole('button', { name: 'Check action items' })
    ).toBeDisabled()
  })

  it('plays all three parts: each wrong turn says why, and the goal is met once', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<PostmortemReviewPlayer scenario={INKWELL_EXPORT_REVIEW} onGoalMet={onGoalMet} />)

    const marks = region('Read the postmortem and mark blaming sentences')
    const named = within(marks).getByRole('checkbox', { name: /Morgan Diaz took command/ })
    await user.click(named)
    await user.click(within(marks).getByRole('button', { name: 'Check marked sentences' }))
    expect(within(marks).getByText(/Naming people is not blaming them/)).toBeVisible()
    await user.click(named)
    for (const pattern of BLAMING) {
      await user.click(within(marks).getByRole('checkbox', { name: pattern }))
    }
    await user.click(within(marks).getByRole('button', { name: 'Check marked sentences' }))
    expect(within(marks).getByText(/Marks complete:/)).toBeVisible()

    const rewrites = region('Rewrite each blaming sentence')
    await user.click(
      within(rewrites).getByRole('radio', { name: /An unusually high level of export activity/ })
    )
    for (const pattern of GOOD_REWRITES.slice(1)) {
      await user.click(within(rewrites).getByRole('radio', { name: pattern }))
    }
    await user.click(within(rewrites).getByRole('button', { name: 'Check rewrites' }))
    expect(within(rewrites).getByText('Passive voice hides what happened')).toBeVisible()
    await user.click(within(rewrites).getByRole('radio', { name: GOOD_REWRITES[0] }))
    await user.click(within(rewrites).getByRole('button', { name: 'Check rewrites' }))
    expect(within(rewrites).getByText(/Part 1 met:/)).toBeVisible()
    expect(screen.getByText('Part 1: blame, done')).toBeVisible()

    const factors = factorsRegion()
    for (const name of [
      'Root cause: the export worker limit was set to 40.',
      /Human error: the author and the reviewer both missed/,
    ]) {
      await user.click(within(factors).getByRole('checkbox', { name }))
    }
    await user.click(within(factors).getByRole('checkbox', { name: FACTORS[0] }))
    await user.click(within(factors).getByRole('button', { name: 'Check contributing factors' }))
    expect(within(factors).getByText('One cause standing in for all of them')).toBeVisible()
    expect(within(factors).getByText('Stops at human error')).toBeVisible()
    expect(within(factors).getByText(/Keep sorting:/)).toBeVisible()
    expect(within(factors).getByText(/1 of 5 contributing factors kept/)).toBeVisible()
    for (const name of [
      'Root cause: the export worker limit was set to 40.',
      /Human error: the author and the reviewer both missed/,
    ]) {
      await user.click(within(factors).getByRole('checkbox', { name }))
    }
    expect(within(factors).getByText(/Click Check contributing factors to re-check/)).toBeVisible()
    for (const pattern of FACTORS.slice(1)) {
      await user.click(within(factors).getByRole('checkbox', { name: pattern }))
    }
    await user.click(within(factors).getByRole('button', { name: 'Check contributing factors' }))
    expect(within(factors).getByText(/Part 2 met:/)).toBeVisible()
    expect(within(factors).getAllByText('Contributing factor')).toHaveLength(5)

    const actions = actionsRegion()
    await user.click(
      within(actions).getByRole('radio', { name: /retake the deploy safety training/ })
    )
    for (const pattern of [GOOD_ACTIONS[0], GOOD_ACTIONS[2], GOOD_ACTIONS[3]]) {
      await user.click(within(actions).getByRole('radio', { name: pattern }))
    }
    await user.click(within(actions).getByRole('button', { name: 'Check action items' }))
    expect(within(actions).getByText('Changes a person, not the system')).toBeVisible()
    expect(within(actions).getByText(/Revise:/)).toBeVisible()
    expect(within(planRegion()).getByText(/to unlock the ranking/)).toBeVisible()
    await user.click(within(actions).getByRole('radio', { name: GOOD_ACTIONS[1] }))
    expect(within(actions).getByText(/Click Check action items to re-check/)).toBeVisible()
    await user.click(within(actions).getByRole('button', { name: 'Check action items' }))
    expect(within(actions).getByText(/Ready to rank:/)).toBeVisible()
    expect(within(actions).getAllByText('Owned, dated and checkable')).toHaveLength(4)

    const plan = planRegion()
    expect(within(plan).getByText(/Exam week opens with 2,300 notebooks/)).toBeVisible()
    await user.click(within(plan).getByRole('button', { name: 'Play the next two weeks' }))
    expect(within(plan).getByText(/It happened again:/)).toBeVisible()
    expect(within(plan).getByText('Recurred (33 min)')).toBeVisible()
    expect(within(plan).getByText('Recurred (28 min)')).toBeVisible()
    expect(onGoalMet).not.toHaveBeenCalled()

    for (const [title, rank] of GOLDEN_RANKS) {
      await user.selectOptions(within(plan).getByLabelText(`Rank for ${title}`), rank)
    }
    expect(within(plan).getByText(/Click Play the next two weeks to replay it/)).toBeVisible()
    expect(within(plan).queryByText('Late')).not.toBeInTheDocument()
    expect(within(plan).getByText('Finishes Friday, May 15')).toBeVisible()
    await user.click(within(plan).getByRole('button', { name: 'Play the next two weeks' }))
    expect(within(plan).getByText(/Part 3 met:/)).toBeVisible()
    expect(within(plan).getAllByText('Prevented')).toHaveLength(2)
    expect(screen.getByText('Goal met')).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledTimes(1)
    expect(onGoalMet).toHaveBeenCalledWith({ scenarioId: 'notebooks-export-review', seed: 517 })
  }, 30_000)

  it('reorders by keyboard, shows what a ranking makes late, and resets and reseeds', async () => {
    const user = userEvent.setup()
    let seed = 900
    render(
      <PostmortemReviewPlayer
        scenario={INKWELL_EXPORT_REVIEW}
        newSeed={() => {
          seed += 1
          return seed
        }}
      />
    )
    await sharpen(user)

    const list = screen.getByRole('list', { name: 'Action items ranked by priority' })
    const titles = () =>
      within(list)
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent)
    expect(titles()).toEqual([
      'Second approver on every config change',
      'Rewrite the export service',
      'Runbook: cancel and re-queue exports',
      'Page when saves fail',
      'Check worker limits, and sync one region first',
      'Give exports their own capped pool',
    ])
    expect(within(list).getAllByText('Late')).toHaveLength(4)

    screen.getByRole('button', { name: 'Move Rewrite the export service down' }).focus()
    await user.keyboard('{Enter}')
    expect(titles()[1]).toBe('Runbook: cancel and re-queue exports')
    expect(screen.getByText('Moved Rewrite the export service to rank 3 of 6.')).toBeInTheDocument()
    screen.getByRole('button', { name: 'Move Rewrite the export service up' }).focus()
    await user.keyboard('{Enter}')
    expect(titles()[1]).toBe('Rewrite the export service')
    expect(
      screen.getByRole('button', { name: 'Move Second approver on every config change up' })
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Move Give exports their own capped pool down' })
    ).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Shuffle order' }))
    expect(screen.getByText(/to unlock the ranking/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Original order' }))
    expect(screen.queryByRole('button', { name: 'Original order' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: BLAMING[0] }))
    await user.click(screen.getByRole('button', { name: 'Start over' }))
    expect(screen.getByRole('checkbox', { name: BLAMING[0] })).not.toBeChecked()
    expect(screen.getByText('Cleared your marks, choices and ranking.')).toBeInTheDocument()
  })

  it('has no axe violations at the start, mid-review and after the follow-up plays', async () => {
    const user = userEvent.setup()
    render(<PostmortemReviewPlayer scenario={INKWELL_EXPORT_REVIEW} />)
    expect(await axeViolations()).toEqual([])

    await user.click(
      within(factorsRegion()).getByRole('checkbox', {
        name: /Maplewood Unified exported 1,200 notebooks at once/,
      })
    )
    await user.click(
      within(factorsRegion()).getByRole('button', { name: 'Check contributing factors' })
    )
    await user.click(
      within(actionsRegion()).getByRole('radio', { name: /^#platform: document how to cancel/ })
    )
    expect(await axeViolations()).toEqual([])

    await sharpen(user)
    await user.click(within(planRegion()).getByRole('button', { name: 'Play the next two weeks' }))
    expect(await axeViolations()).toEqual([])
  }, 30_000)
})
