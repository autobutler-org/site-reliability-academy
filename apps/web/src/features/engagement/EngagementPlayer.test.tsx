import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { INKWELL_SRE_ENGAGEMENT } from '@sra/engine/engagement/scenarios'
import { axeViolations } from '../../test/axe'
import { EngagementPlayer } from './EngagementPlayer'

describe('EngagementPlayer', () => {
  it('renders reading-and-choosing controls only, with real tables and an accessible toil chart', () => {
    const { container } = render(<EngagementPlayer scenario={INKWELL_SRE_ENGAGEMENT} />)

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Working with SRE at Inkwell' })
    ).toBeVisible()

    // Three real tables with headers for the on-call health report.
    const tables = screen.getAllByRole('table')
    expect(tables).toHaveLength(3)
    expect(screen.getByRole('columnheader', { name: 'Healthy benchmark' })).toBeVisible()
    expect(screen.getByRole('columnheader', { name: 'Engineer-weeks' })).toBeVisible()
    expect(screen.getByRole('columnheader', { name: 'Primary shifts' })).toBeVisible()
    expect(screen.getByRole('rowheader', { name: /Alex Chen/ })).toBeVisible()

    // Toil chart has an accessible role="img" label and text figcaption summary.
    expect(screen.getByRole('img', { name: /60 engineer-weeks/ })).toBeVisible()
    expect(screen.getByText(/Text summary: Out of 96 engineer-weeks/)).toBeVisible()
  })

  it('enforces SRE capacity, explains tempting misfits, catches harmful asks/offers, and reaches Goal met', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<EngagementPlayer scenario={INKWELL_SRE_ENGAGEMENT} onGoalMet={onGoalMet} />)

    const part1 = screen.getByRole('region', {
      name: 'Choose an engagement model for three Inkwell teams',
    })
    const billingGroup = within(part1).getByRole('group', { name: 'Billing & Checkout' })
    const webGroup = within(part1).getByRole('group', { name: 'Notebooks Web & Search' })
    const betaGroup = within(part1).getByRole('group', { name: 'Classroom Templates Beta' })

    // Try over-capacity first (2 Embedded = 6 of 4 units).
    await user.click(within(billingGroup).getByRole('radio', { name: /Embedded \(3 units\)/ }))
    await user.click(within(webGroup).getByRole('radio', { name: /Embedded \(3 units\)/ }))
    await user.click(within(betaGroup).getByRole('radio', { name: /Self-managed \(0 units\)/ }))
    expect(within(part1).getByText('Over capacity by 2 units')).toBeVisible()

    await user.click(within(part1).getByRole('button', { name: 'Play next two quarters' }))
    expect(within(part1).getByText('Over SRE capacity')).toBeVisible()
    expect(within(part1).getByText(/exceeds Inkwell’s 4-unit limit by 2/)).toBeVisible()

    // Try Billing's tempting misfit (Consulting) within capacity (2 + 1 + 0 = 3 units).
    await user.click(within(billingGroup).getByRole('radio', { name: /Consulting \(2 units\)/ }))
    await user.click(within(webGroup).getByRole('radio', { name: /Platform \(1 unit\)/ }))
    expect(within(part1).getByText(/You changed a team’s engagement model/)).toBeVisible()
    await user.click(within(part1).getByRole('button', { name: 'Play next two quarters' }))
    expect(within(part1).getByText('Tempting misfit')).toBeVisible()
    expect(within(part1).getByText(/Consulting looks tempting/)).toBeVisible()

    // Switch Billing to Embedded (3 + 1 + 0 = 4 units) -> Part 1 met.
    await user.click(within(billingGroup).getByRole('radio', { name: /Embedded \(3 units\)/ }))
    await user.click(within(part1).getByRole('button', { name: 'Play next two quarters' }))
    expect(within(part1).getByText(/Part 1 met:/)).toBeVisible()
    expect(onGoalMet).not.toHaveBeenCalled()

    // Part 2: test harmful asks/offers (add alert, try harder, hire hero) first.
    const part2 = screen.getByRole('region', {
      name: 'Read the on-call health report and choose what to ask for and offer',
    })
    await user.click(within(part2).getByRole('checkbox', { name: /Add tighter CPU/ }))
    await user.click(within(part2).getByRole('checkbox', { name: /try harder/ }))
    await user.click(within(part2).getByRole('checkbox', { name: /hero bonus/ }))
    await user.click(within(part2).getByRole('button', { name: 'Check asks and offers' }))

    const traps = within(part2).getByRole('list', { name: 'Harmful reactions spotted' })
    expect(within(traps).getByText(/Adding more noisy alerts:/)).toBeVisible()
    expect(within(traps).getByText(/Asking people to try harder:/)).toBeVisible()
    expect(within(traps).getByText(/Rewarding or hiring a hero:/)).toBeVisible()

    // Uncheck harmful choices, check all 5 helpful asks and offers -> Part 2 met & Goal met.
    await user.click(within(part2).getByRole('checkbox', { name: /Add tighter CPU/ }))
    await user.click(within(part2).getByRole('checkbox', { name: /try harder/ }))
    await user.click(within(part2).getByRole('checkbox', { name: /hero bonus/ }))
    expect(within(part2).getByText(/You updated your asks or offers/)).toBeVisible()

    for (const pattern of [
      /Delete or downgrade the 96 non-actionable pages/,
      /Automate the top two toil drivers/,
      /Document billing runbooks/,
      /Protect dedicated roadmap capacity/,
      /Co-sign an SLO and error budget policy/,
    ]) {
      await user.click(within(part2).getByRole('checkbox', { name: pattern }))
    }

    await user.click(within(part2).getByRole('button', { name: 'Check asks and offers' }))
    expect(within(part2).getByText(/Part 2 met:/)).toBeVisible()
    expect(screen.getByText('Goal met')).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledWith({
      scenarioId: 'inkwell-sre-engagement',
      seed: 801,
    })
  })

  it('supports reset, shuffle, and returning to original order', async () => {
    const user = userEvent.setup()
    let seed = 850
    render(
      <EngagementPlayer
        scenario={INKWELL_SRE_ENGAGEMENT}
        newSeed={() => {
          seed += 1
          return seed
        }}
      />
    )

    await user.click(screen.getByRole('checkbox', { name: /Add tighter CPU/ }))
    await user.click(screen.getByRole('button', { name: 'Start over' }))
    expect(screen.getByRole('checkbox', { name: /Add tighter CPU/ })).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Shuffle options' }))
    expect(screen.getByRole('button', { name: 'Original order' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Original order' }))
    expect(screen.queryByRole('button', { name: 'Original order' })).not.toBeInTheDocument()
  })

  it('has no axe accessibility violations before and after evaluating both parts', async () => {
    const user = userEvent.setup()
    render(<EngagementPlayer scenario={INKWELL_SRE_ENGAGEMENT} />)

    expect(await axeViolations()).toEqual([])

    const billingGroup = screen.getByRole('group', { name: 'Billing & Checkout' })
    const webGroup = screen.getByRole('group', { name: 'Notebooks Web & Search' })
    const betaGroup = screen.getByRole('group', { name: 'Classroom Templates Beta' })
    await user.click(within(billingGroup).getByRole('radio', { name: /Embedded \(3 units\)/ }))
    await user.click(within(webGroup).getByRole('radio', { name: /Platform \(1 unit\)/ }))
    await user.click(within(betaGroup).getByRole('radio', { name: /Self-managed \(0 units\)/ }))
    await user.click(screen.getByRole('button', { name: 'Play next two quarters' }))

    await user.click(screen.getByRole('checkbox', { name: /Delete or downgrade/ }))
    await user.click(screen.getByRole('checkbox', { name: /Add tighter CPU/ }))
    await user.click(screen.getByRole('button', { name: 'Check asks and offers' }))

    expect(await axeViolations()).toEqual([])
  })
})
