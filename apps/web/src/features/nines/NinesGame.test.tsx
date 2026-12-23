import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { LAUNCH_OR_FIX, NINES_HALF_YEAR, NINES_YEAR } from '@sra/engine/decision/scenarios'
import type { StorageLike } from '../../progress/store'
import { loadSimulationRuns } from './history'
import { NinesGame } from './NinesGame'

function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

describe('the nines game', () => {
  it('lets the learner promise 100% after Kai’s warning, and shows what it cost', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    render(<NinesGame scenario={NINES_HALF_YEAR} storage={storage} onKeep={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Promise 100%' }))
    expect(screen.getByText(/A 100% promise leaves no error budget/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Promise 100% anyway' }))

    // Shipping is frozen, with Kai's reason.
    const ship = screen.getByRole('button', { name: 'Ship the next feature' })
    expect(ship).toBeDisabled()
    expect(ship).toHaveAccessibleDescription(/Shipping is frozen/)

    for (let month = 1; month < 6; month++) {
      await user.click(screen.getByRole('button', { name: 'Keep going' }))
    }

    expect(screen.getByText(/Promised 100%\. Delivered 99\.99\d\d%/)).toBeInTheDocument()
    const ledger = screen.getByRole('table', { name: 'What each nine cost and saved' })
    const promise = within(ledger).getByRole('row', { name: /^100%/ })
    expect(promise).toHaveTextContent('Cost more than it returned')
    expect(loadSimulationRuns(storage)).toHaveLength(1)
  })

  it('compares a run with the learner’s earlier ones, and only those', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    render(<NinesGame scenario={NINES_HALF_YEAR} storage={storage} onKeep={vi.fn()} />)

    for (let month = 0; month < 6; month++) {
      await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    }
    await user.click(screen.getByRole('button', { name: 'Play again with the same luck' }))
    await user.click(screen.getByRole('button', { name: 'Buy the next nine' }))
    await user.click(screen.getByRole('button', { name: 'Keep going' }))
    for (let month = 2; month < 6; month++) {
      await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    }

    const runs = screen.getByRole('table', { name: 'Your runs of this game' })
    const rows = within(runs).getAllByRole('row').slice(1)
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^199\.9%6/),
      expect.stringMatching(/^This run99\.99%4/),
    ])
  })

  it('takes an SLO but not 100%', async () => {
    const user = userEvent.setup()
    const onKeep = vi.fn()
    render(<NinesGame scenario={NINES_HALF_YEAR} storage={undefined} onKeep={onKeep} />)
    for (let month = 0; month < 6; month++) {
      await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    }
    await user.click(screen.getByRole('button', { name: '100%' }))
    expect(onKeep).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '99.99%' }))
    expect(onKeep).toHaveBeenCalledWith(0.9999)
  })

  it('plays the quarterly year-long scenario with SLA contract status and no Keep prompt', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    render(<NinesGame scenario={NINES_YEAR} storage={storage} onKeep={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Quarter 1 of 4' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Buy the next nine' }))
    expect(screen.getByRole('heading', { name: 'Quarter 1 report' })).toBeInTheDocument()
    expect(screen.getByText(/Starts Quarter 2/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Buy the next nine' }))
    expect(screen.getByText(/\+\$150k \(SLA met\)/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))

    expect(screen.getByRole('heading', { name: 'Morgan’s review' })).toBeInTheDocument()
    expect(screen.getByText(/\$450k \(3 of 3 quarters met\)/)).toBeInTheDocument()
    const ledger = screen.getByRole('table', { name: 'What each nine cost and saved' })
    expect(within(ledger).getByRole('row', { name: /^99\.9%/ })).toHaveTextContent(
      'Returned more than it cost'
    )
    expect(within(ledger).getByRole('row', { name: /^99\.99%/ })).toHaveTextContent(
      'Returned more than it cost'
    )
    expect(screen.queryByRole('heading', { name: 'Your first SLO' })).not.toBeInTheDocument()
  })

  it('plays the launch-or-fix policy quarter: override works once then fails, honoring pays off', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    render(<NinesGame scenario={LAUNCH_OR_FIX} storage={storage} onKeep={vi.fn()} />)

    expect(
      screen.getByRole('heading', { name: 'Inkwell Notebooks error budget policy' })
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sprint 1 of 6' })).toBeInTheDocument()
    expect(screen.getByText(/Jordan Hayes:/)).toBeInTheDocument()

    // Run 1: override every freeze.
    await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    expect(screen.getByText(/Sprint 3 is now in a feature freeze/)).toBeInTheDocument()

    // Sprint 3 override works out once.
    await user.click(screen.getByRole('button', { name: 'Override the freeze and ship anyway' }))
    expect(screen.getByText(/Oakridge loved the demo/)).toBeInTheDocument()

    // Sprint 4 override triggers the 75-minute connection-pool outage.
    await user.click(screen.getByRole('button', { name: 'Override the freeze and ship anyway' }))
    expect(screen.getByText(/The override luck ran out/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Override the freeze and ship anyway' }))
    await user.click(screen.getByRole('button', { name: 'Override the freeze and ship anyway' }))

    expect(screen.getByRole('heading', { name: 'Morgan’s review' })).toBeInTheDocument()
    expect(screen.getByText(/You overrode the freeze 4 times/)).toBeInTheDocument()

    // Run 2: replay with same luck and honor the freeze.
    await user.click(screen.getByRole('button', { name: 'Play again with the same luck' }))
    await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    await user.click(screen.getByRole('button', { name: 'Honor the freeze: fix reliability' }))
    expect(screen.getByText(/Freeze lifted/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    expect(screen.getByText(/rode straight through it/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))

    expect(screen.getByText(/You honored the freeze when the budget ran out/)).toBeInTheDocument()
    const runs = screen.getByRole('table', { name: 'Your runs of this game' })
    const rows = within(runs).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent(/^1460/)
    expect(rows[1]).toHaveTextContent(/^This run051/)
  })
})
