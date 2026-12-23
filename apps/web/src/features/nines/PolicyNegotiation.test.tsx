import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { POLICY_NEGOTIATION } from '@sra/engine/decision/scenarios'
import { PolicyNegotiation } from './PolicyNegotiation'

type User = ReturnType<typeof userEvent.setup>

function renderPlayer() {
  render(
    <PolicyNegotiation
      scenario={POLICY_NEGOTIATION}
      negotiation={POLICY_NEGOTIATION.negotiation!}
    />
  )
}

async function choose(user: User, ...positions: readonly (string | RegExp)[]) {
  for (const name of positions) await user.click(screen.getByRole('button', { name }))
}

async function playQuarter(user: User) {
  await user.click(screen.getByRole('button', { name: 'Sign it and start the quarter' }))
  for (let sprint = 1; sprint <= 6; sprint++) {
    await user.click(screen.getByRole('button', { name: `Play sprint ${sprint} of 6` }))
  }
}

describe('the policy negotiation player (week 12)', () => {
  it('opens on the first clause with Devon’s ask and nothing typed', () => {
    renderPlayer()
    expect(
      screen.getByRole('heading', { name: 'Clause 1 of 4: When the budget is spent' })
    ).toBeInTheDocument()
    expect(screen.getByText(/Devon Park:/)).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Feature launches stop until the budget recovers' })
    ).toHaveAccessibleDescription(/The sprint goes to reliability work/)
  })

  it('plays a toothless policy: followed to the letter, and the surge still lands', async () => {
    const user = userEvent.setup()
    renderPlayer()
    await choose(user, /^Nothing automatic/)
    expect(
      screen.getByRole('heading', { name: 'Clause 3 of 4: What counts against the budget' })
    ).toHaveFocus()
    await choose(user, /^Everything a user felt counts/)
    expect(screen.getByText('Devon pushed back. Hold, or give way?')).toBeInTheDocument()
    await choose(user, 'Hold: it all counts', /^While budget is left, product launches/)

    const policy = screen.getByRole('region', { name: 'The policy to sign' })
    expect(within(policy).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByRole('heading', { name: 'The policy to sign' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Sign it and start the quarter' }))
    await user.click(screen.getByRole('button', { name: 'Play sprint 1 of 6' }))
    expect(screen.getByRole('heading', { name: 'Sprint 1 of 6' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Play sprint 2 of 6' }))
    await user.click(screen.getByRole('button', { name: 'Play sprint 3 of 6' }))
    expect(screen.getByText(/nothing in the policy says stop/)).toBeInTheDocument()
    expect(screen.getByText(/It looked like getting away with it/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Play sprint 4 of 6' }))
    const sprint4 = screen.getByRole('region', { name: 'Sprint 4 of 6' })
    expect(within(sprint4).getByText(/down for 75 minutes/)).toBeInTheDocument()
    expect(within(sprint4).getByRole('row', { name: /Oakridge Unified SLA/ })).toHaveTextContent(
      'Breached'
    )
    await user.click(screen.getByRole('button', { name: 'Play sprint 5 of 6' }))
    await user.click(screen.getByRole('button', { name: 'Play sprint 6 of 6' }))

    expect(screen.getByRole('heading', { name: 'Morgan’s review' })).toHaveFocus()
    expect(screen.getByText(/A budget with no consequence is a report/)).toBeInTheDocument()
    expect(screen.getByText(/in sprint 3, and 4 launches went out that way/)).toBeInTheDocument()
    expect(
      screen.getByText('Ship, Ship, Override, Override, Override, Override')
    ).toBeInTheDocument()
  })

  it('lets a rigid policy be talked into an acceptable one, and compares the two agreements', async () => {
    const user = userEvent.setup()
    renderPlayer()

    await choose(user, /^Feature launches stop/, /^Nobody: the rule has no exceptions/)
    expect(screen.getByText(/a problem to take to the CTO/)).toBeInTheDocument()
    await choose(
      user,
      'Hold: no exceptions',
      /^Everything a user felt counts/,
      'Hold: it all counts',
      /^Nothing extra/,
      'Hold: nothing extra'
    )
    await playQuarter(user)
    expect(screen.getByText(/A policy too rigid to bend breaks/)).toBeInTheDocument()
    expect(screen.getByText(/The CTO never signed our document/)).toBeInTheDocument()
    expect(screen.getAllByText(/arriving late and by order/)).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Negotiate again' }))
    expect(
      screen.getByRole('heading', { name: 'Clause 1 of 4: When the budget is spent' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Morgan’s review' })).not.toBeInTheDocument()

    await choose(
      user,
      /^Feature launches stop/,
      /^Nobody: the rule has no exceptions/,
      /^Add a path: the CTO decides/,
      /^Everything a user felt counts/,
      'Hold: it all counts',
      /^Nothing extra/,
      /^Offer: while budget is left/
    )
    const policy = screen.getByRole('region', { name: 'The policy to sign' })
    expect(within(policy).getAllByRole('listitem')).toHaveLength(4)
    expect(policy).toHaveTextContent('Only the CTO can override')
    expect(policy).not.toHaveTextContent('Nobody can override this policy.')
    await playQuarter(user)

    expect(screen.getByText(/The policy held: no launch went out/)).toBeInTheDocument()
    expect(screen.getByText(/the dashboard slips a sprint/)).toBeInTheDocument()
    expect(screen.getByText(/the hardened connection pool rode through it/)).toBeInTheDocument()
    expect(screen.getByText('Ship, Ship, Fix, Ship, Ship, Ship')).toBeInTheDocument()

    const runs = screen.getByRole('table', { name: 'Your agreements this visit' })
    const rows = within(runs).getAllByRole('row').slice(1)
    expect(rows.map((row) => row.textContent)).toEqual([
      '1No, from sprint 345 of 6$557k',
      'This oneYes56 of 6$578k',
    ])
  })

  it('shows both counts of the budget when the policy leaves something out', async () => {
    const user = userEvent.setup()
    renderPlayer()
    await choose(
      user,
      /^Feature launches stop/,
      /^The CTO decides/,
      /^Planned maintenance does not count/,
      /^While budget is left, product launches/
    )
    await user.click(screen.getByRole('button', { name: 'Sign it and start the quarter' }))
    await user.click(screen.getByRole('button', { name: 'Play sprint 1 of 6' }))
    await user.click(screen.getByRole('button', { name: 'Play sprint 2 of 6' }))
    const sprint2 = screen.getByRole('region', { name: 'Sprint 2 of 6' })
    expect(within(sprint2).getByRole('row', { name: /by the policy’s count/ })).toHaveTextContent(
      'budget left'
    )
    expect(
      within(sprint2).getByRole('row', { name: /counting everything users felt/ })
    ).toHaveTextContent('spent')
    await user.click(screen.getByRole('button', { name: 'Play sprint 3 of 6' }))
    expect(screen.getByText(/By the policy’s count there is budget left/)).toBeInTheDocument()
  })

  it('starts over before signing without recording an agreement', async () => {
    const user = userEvent.setup()
    renderPlayer()
    await choose(user, /^Nothing automatic/)
    expect(screen.getByRole('heading', { name: 'The negotiation so far' })).toBeInTheDocument()
    await choose(user, /^Planned maintenance and dependency/, /^Budget left over is product/)
    await user.click(screen.getByRole('button', { name: 'Start the negotiation over' }))
    expect(screen.queryByRole('heading', { name: 'The policy to sign' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Clause 1 of 4: When the budget is spent' })
    ).toBeInTheDocument()
  })
})
