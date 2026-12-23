import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { INKWELL_EXPORT_POSTMORTEM } from '@sra/engine/postmortem/scenarios'
import { axeViolations } from '../../test/axe'
import { PostmortemPlayer } from './PostmortemPlayer'

const BLAMING_PATTERNS = [
  /Alex Chen carelessly raised/,
  /Kai Nakamura missed the spike/,
  /Morgan Diaz delayed the rollback/,
  /Alex Chen pushed the export limit change straight/,
  /Engineers on the Notebooks team cut corners/,
]

const GOOD_REWRITE_PATTERNS = [
  /A configuration change raised the PDF export worker limit/,
  /Support lead Taylor Brooks flagged save timeouts/,
  /Rollback started twelve minutes after the deploy/,
  /The deployment pipeline applied configuration changes/,
  /Background PDF export workers and live document saves shared/,
]

describe('PostmortemPlayer', () => {
  it('renders a readable postmortem with zero text inputs and locks rewrites until marks are found', () => {
    const { container } = render(<PostmortemPlayer scenario={INKWELL_EXPORT_POSTMORTEM} />)

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Afterwards: the May 12 postmortem and Q3 plan',
      })
    ).toBeVisible()
    expect(screen.getByRole('article', { name: 'Postmortem INC-204' })).toBeVisible()
    expect(screen.getByText(/Find all 5 blaming sentences/)).toBeVisible()
  })

  it('guides through false-positive marks, rewrite traps, roadmap trade-offs, and goal completion', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<PostmortemPlayer scenario={INKWELL_EXPORT_POSTMORTEM} onGoalMet={onGoalMet} />)

    const markRegion = screen.getByRole('region', {
      name: 'Read the postmortem and mark blaming sentences',
    })

    // Mark one clean sentence to verify false-positive feedback.
    const cleanBox = within(markRegion).getByRole('checkbox', {
      name: /On Tuesday, May 12, live document saves/,
    })
    await user.click(cleanBox)
    await user.click(within(markRegion).getByRole('button', { name: 'Check marked sentences' }))
    expect(within(markRegion).getByText('Already blameless')).toBeVisible()

    // Unmark clean sentence and mark all 5 blaming sentences.
    await user.click(cleanBox)
    expect(
      within(markRegion).getByText(
        'You updated your marks — click Check marked sentences to re-check.'
      )
    ).toBeVisible()
    for (const pattern of BLAMING_PATTERNS) {
      await user.click(within(markRegion).getByRole('checkbox', { name: pattern }))
    }
    await user.click(within(markRegion).getByRole('button', { name: 'Check marked sentences' }))
    expect(within(markRegion).getByText(/Marks complete:/)).toBeVisible()

    // Try all three rewrite traps first.
    const rewriteRegion = screen.getByRole('region', { name: 'Rewrite each blaming sentence' })
    expect(within(rewriteRegion).getByRole('button', { name: 'Check rewrites' })).toBeDisabled()

    await user.click(
      within(rewriteRegion).getByRole('radio', { name: /The code reviewer failed to catch/ })
    )
    await user.click(
      within(rewriteRegion).getByRole('radio', {
        name: /Concerns were eventually noted internally/,
      })
    )
    await user.click(
      within(rewriteRegion).getByRole('radio', {
        name: /The team opened a revert pull request/,
      })
    )
    await user.click(within(rewriteRegion).getByRole('radio', { name: GOOD_REWRITE_PATTERNS[3] }))
    await user.click(within(rewriteRegion).getByRole('radio', { name: GOOD_REWRITE_PATTERNS[4] }))

    await user.click(within(rewriteRegion).getByRole('button', { name: 'Check rewrites' }))
    const trapsList = within(rewriteRegion).getByRole('list', { name: 'Rewrite traps spotted' })
    expect(within(trapsList).getByText(/Blame moved to someone else:/)).toBeVisible()
    expect(within(trapsList).getByText(/Passive voice hides what happened:/)).toBeVisible()
    expect(within(trapsList).getByText(/Drops the concrete fact:/)).toBeVisible()

    // Pick all five good rewrites.
    for (const pattern of GOOD_REWRITE_PATTERNS.slice(0, 3)) {
      await user.click(within(rewriteRegion).getByRole('radio', { name: pattern }))
    }
    await user.click(within(rewriteRegion).getByRole('button', { name: 'Check rewrites' }))
    expect(within(rewriteRegion).getByText(/Part 1 met:/)).toBeVisible()
    expect(onGoalMet).not.toHaveBeenCalled()

    // Part 2: first try running Q3 on the starting order (fails), then arrange a balanced plan.
    const roadmapRegion = screen.getByRole('region', {
      name: 'Rank action items against the Q3 roadmap',
    })
    await user.click(within(roadmapRegion).getByRole('button', { name: 'Play next quarter (Q3)' }))
    expect(within(roadmapRegion).getByText(/Plan went wrong:/)).toBeVisible()

    // Rank a balanced 10-week plan using accessible rank selects (no dragging).
    await user.selectOptions(
      within(roadmapRegion).getByLabelText(
        'Rank for Isolate export workers onto their own database pool'
      ),
      '1'
    )
    await user.selectOptions(
      within(roadmapRegion).getByLabelText(
        'Rank for Add config limit checks, canary rollout, and one-click revert'
      ),
      '2'
    )
    await user.selectOptions(
      within(roadmapRegion).getByLabelText(
        'Rank for Page on customer-facing save errors instead of server crashes'
      ),
      '3'
    )
    await user.selectOptions(
      within(roadmapRegion).getByLabelText('Rank for District roster sync for fall renewals'),
      '4'
    )
    await user.selectOptions(
      within(roadmapRegion).getByLabelText('Rank for Offline draft sync across tabs and mobile'),
      '5'
    )

    await user.click(within(roadmapRegion).getByRole('button', { name: 'Play next quarter (Q3)' }))
    expect(within(roadmapRegion).getByText(/Part 2 met:/)).toBeVisible()
    expect(screen.getByText('Goal met')).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledWith({
      scenarioId: 'notebooks-export-postmortem',
      seed: 701,
    })
  })

  it('supports keyboard-only backlog reordering with Move up and Move down, plus reset and reseed', async () => {
    const user = userEvent.setup()
    let seed = 800
    render(
      <PostmortemPlayer
        scenario={INKWELL_EXPORT_POSTMORTEM}
        newSeed={() => {
          seed += 1
          return seed
        }}
      />
    )

    const list = screen.getByRole('list', { name: 'Q3 backlog ranked by priority' })
    const titles = () =>
      within(list)
        .getAllByRole('heading', { level: 4 })
        .map((h) => h.textContent)

    const firstBefore = titles()[0]!
    const secondBefore = titles()[1]!

    const moveDownFirst = screen.getByRole('button', { name: `Move ${firstBefore} down` })
    moveDownFirst.focus()
    await user.keyboard('{Enter}')
    expect(titles()[0]).toBe(secondBefore)
    expect(titles()[1]).toBe(firstBefore)

    const moveUpFirst = screen.getByRole('button', { name: `Move ${firstBefore} up` })
    moveUpFirst.focus()
    await user.keyboard('{Enter}')
    expect(titles()[0]).toBe(firstBefore)

    await user.click(screen.getByRole('button', { name: 'Shuffle order' }))
    expect(screen.getByRole('button', { name: 'Original order' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Original order' }))
    expect(screen.queryByRole('button', { name: 'Original order' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: BLAMING_PATTERNS[0] }))
    await user.click(screen.getByRole('button', { name: 'Start over' }))
    expect(screen.getByRole('checkbox', { name: BLAMING_PATTERNS[0] })).not.toBeChecked()
  })

  it('has no axe accessibility violations across marking, rewriting, and quarter replay states', async () => {
    const user = userEvent.setup()
    render(<PostmortemPlayer scenario={INKWELL_EXPORT_POSTMORTEM} />)

    expect(await axeViolations()).toEqual([])

    for (const pattern of BLAMING_PATTERNS) {
      await user.click(screen.getByRole('checkbox', { name: pattern }))
    }
    await user.click(screen.getByRole('button', { name: 'Check marked sentences' }))
    expect(await axeViolations()).toEqual([])

    for (const pattern of GOOD_REWRITE_PATTERNS) {
      await user.click(screen.getByRole('radio', { name: pattern }))
    }
    await user.click(screen.getByRole('button', { name: 'Check rewrites' }))
    await user.click(screen.getByRole('button', { name: 'Play next quarter (Q3)' }))
    expect(await axeViolations()).toEqual([])
  }, 30_000)
})
