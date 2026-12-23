import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { INKWELL_WIDER_JOB } from '@sra/engine/engagement/scenarios'
import { axeViolations } from '../../test/axe'
import { WiderJobPlayer } from './WiderJobPlayer'

describe('WiderJobPlayer', () => {
  it('renders reading-and-choosing controls only, with SRE diagnostics and all nine PRR dossier sections', () => {
    const { container } = render(<WiderJobPlayer scenario={INKWELL_WIDER_JOB} />)

    expect(container.querySelector('input[type="text"], textarea')).toBeNull()
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'The wider job at Inkwell: SRE engagement and readiness review',
      })
    ).toBeVisible()
    expect(screen.getByText('Currently on SRE pager')).toBeVisible()

    for (const heading of [
      '1. Architecture summary',
      '2. SLOs',
      '3. Dashboards and alerts',
      '4. Runbooks',
      '5. Capacity numbers',
      '6. Dependencies',
      '7. Rollback plan',
      '8. Secrets and access',
      '9. Backup and restore evidence',
    ]) {
      expect(screen.getByRole('heading', { level: 4, name: heading })).toBeVisible()
    }
  })

  it('plays SRE burnout when over-committed, then reaches Goal met via hand-back and defensible PRR', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<WiderJobPlayer scenario={INKWELL_WIDER_JOB} onGoalMet={onGoalMet} />)

    const part1 = screen.getByRole('region', {
      name: 'SRE lead engagement decisions and team health',
    })
    const billing = within(part1).getByRole('group', { name: 'District Billing & Ledger' })
    const gradebook = within(part1).getByRole('group', { name: 'Inkwell Gradebook Sync' })
    const legacy = within(part1).getByRole('group', { name: 'Legacy PDF & CSV Exports' })
    const portal = within(part1).getByRole('group', { name: 'District Admin Portal' })

    // Over-commit SRE (3 + 3 + 3 + 2 = 11 of 6 units) -> plays Q1/Q2 and burns out SRE team.
    await user.click(within(billing).getByRole('radio', { name: /Embedded \(3 units\)/ }))
    await user.click(within(gradebook).getByRole('radio', { name: /Embedded \(3 units\)/ }))
    await user.click(within(legacy).getByRole('radio', { name: /Embedded \(3 units\)/ }))
    await user.click(within(portal).getByRole('radio', { name: /Consulting \(2 units\)/ }))
    expect(within(part1).getByText(/Over-committed by 5 units/)).toBeVisible()

    await user.click(within(part1).getByRole('button', { name: 'Play next two quarters' }))
    expect(within(part1).getByText('SRE team burned out')).toBeVisible()
    expect(
      within(part1).getByRole('table', { name: 'SRE team health across Q1 and Q2' })
    ).toBeVisible()

    // Fix engagement decisions: Embedded (3) + Consulting (2) + Hand pager back (0) + Platform (1) = 6 units.
    await user.click(within(gradebook).getByRole('radio', { name: /Consulting \(2 units\)/ }))
    await user.click(within(legacy).getByRole('radio', { name: /Hand pager back \(0 units\)/ }))
    await user.click(within(portal).getByRole('radio', { name: /Platform \(1 unit\)/ }))
    expect(within(part1).getByText(/You updated an engagement choice/)).toBeVisible()
    await user.click(within(part1).getByRole('button', { name: 'Play next two quarters' }))
    expect(within(part1).getByText('Part 1 met')).toBeVisible()
    expect(onGoalMet).not.toHaveBeenCalled()

    // Part 2: first try unconditional Launch with nothing marked -> Too loose.
    const part2 = screen.getByRole('region', {
      name: 'Production readiness review for Inkwell Gradebook Sync',
    })
    const decisionGroup = within(part2).getByRole('group', {
      name: 'Your launch readiness decision',
    })
    await user.click(within(decisionGroup).getByRole('radio', { name: /^Launch Approve general/ }))
    await user.click(within(part2).getByRole('button', { name: 'Play the launch' }))
    expect(within(part2).getByText('Too loose')).toBeVisible()
    expect(within(part2).getByRole('list', { name: 'Played launch timeline' })).toBeVisible()

    // Mark the 5 real blockers as Launch-blocking, and 1 healthy area too -> Too strict.
    const blockerTitles = [
      'Outbound SIS mutual-TLS certificate expires in 19 days with no owner',
      'Launch migration drops a live column with no backward-compatible rollback',
      'Single shared `gradebook_admin` superuser credential across app and humans',
      'No audit trail for production cluster or database changes',
      'Nightly snapshots enabled, but restore failed in staging and was never re-tested',
    ]
    for (const title of blockerTitles) {
      const group = within(part2).getByRole('group', { name: title })
      await user.click(within(group).getByRole('radio', { name: 'Launch-blocking finding' }))
    }
    const sloGroup = within(part2).getByRole('group', {
      name: 'Numeric availability & freshness SLOs with co-signed error budget policy',
    })
    await user.click(within(sloGroup).getByRole('radio', { name: 'Launch-blocking finding' }))
    await user.click(within(decisionGroup).getByRole('radio', { name: /^Not yet/ }))
    await user.click(within(part2).getByRole('button', { name: 'Play the launch' }))
    expect(within(part2).getByText('Too strict')).toBeVisible()

    // Unblock the healthy SLO section and mark the 2 follow-ups -> Defensible & Goal met!
    await user.click(within(sloGroup).getByRole('radio', { name: 'No finding (looks good)' }))
    for (const title of [
      'Per-district Support latency breakdown panel queued for week 2',
      'Draft runbook for secondary manual CSV override tool',
    ]) {
      const group = within(part2).getByRole('group', { name: title })
      await user.click(
        within(group).getByRole('radio', { name: 'Non-blocking finding (follow-up)' })
      )
    }
    expect(within(part2).getByText(/You changed a finding rating or launch decision/)).toBeVisible()
    await user.click(within(part2).getByRole('button', { name: 'Play the launch' }))

    expect(within(part2).getByText('Defensible decision')).toBeVisible()
    expect(screen.getByText('Goal met')).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledWith({
      scenarioId: 'inkwell-wider-job',
      seed: 2601,
    })
  })

  it('supports reset, reseed, returning to original seed, and has no axe violations', async () => {
    const user = userEvent.setup()
    let seed = 2650
    render(
      <WiderJobPlayer
        scenario={INKWELL_WIDER_JOB}
        newSeed={() => {
          seed += 1
          return seed
        }}
      />
    )

    expect(await axeViolations()).toEqual([])

    const decisionGroup = screen.getByRole('group', { name: 'Your launch readiness decision' })
    await user.click(within(decisionGroup).getByRole('radio', { name: /^Launch with conditions/ }))
    await user.click(screen.getByRole('button', { name: 'Play the launch' }))

    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Start over' }))
    expect(
      within(decisionGroup).getByRole('radio', { name: /^Launch with conditions/ })
    ).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'New seed' }))
    expect(screen.getByRole('button', { name: 'Original seed' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Original seed' }))
    expect(screen.queryByRole('button', { name: 'Original seed' })).not.toBeInTheDocument()
  })
})
