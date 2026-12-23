import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { IMAGE_SERVER_EXERCISE, PUBSUB_BROKER_EXERCISE } from '@sra/engine/capacity/scenarios'
import { axeViolations } from '../../test/axe'
import { CapacityCalculator } from './CapacityCalculator'

describe('CapacityCalculator', () => {
  it('plays an exercise wrong first, then right, to its goal state and unlocks the worked calculation only after an attempt', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<CapacityCalculator exercise={IMAGE_SERVER_EXERCISE} onGoalMet={onGoalMet} />)

    expect(
      screen.getByRole('heading', { level: 2, name: 'Inkwell Media: Image Server' })
    ).toBeVisible()
    expect(screen.getByText('In progress')).toBeVisible()
    expect(screen.getByText('±30% tolerance')).toBeVisible()
    expect(screen.getByRole('table', { name: /Capacity sizing givens/ })).toHaveTextContent(
      '5 million / day'
    )
    expect(
      screen.queryByRole('heading', { name: 'Worked reference calculation' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /worked reference calculation/i })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Check estimates' }))
    expect(screen.getByRole('status')).toHaveTextContent(
      /Enter a valid positive number for every quantity/
    )
    expect(screen.getByLabelText('Peak read requests per second')).toHaveAttribute(
      'aria-invalid',
      'true'
    )
    expect(
      screen.queryByRole('button', { name: /worked reference calculation/i })
    ).not.toBeInTheDocument()
    expect(onGoalMet).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Peak read requests per second'), '1157')
    await user.type(screen.getByLabelText('Peak egress bandwidth'), '0.52')
    await user.type(screen.getByLabelText('Replicated storage per year'), '1.64')
    await user.selectOptions(screen.getByLabelText('Unit for Replicated storage per year'), 'TB')
    await user.type(screen.getByLabelText('Serving instances needed (N+2)'), '2')

    await user.click(screen.getByRole('button', { name: 'Check estimates' }))
    expect(screen.getByRole('status')).toHaveTextContent(/0 of 4 estimates within tolerance/)
    expect(screen.getByText(/Likely mistake: Average used instead of peak/)).toBeVisible()
    expect(screen.getByText(/Likely mistake: Bits vs\. bytes/)).toBeVisible()
    expect(screen.getByText(/Likely mistake: 1,000× unit slip/)).toBeVisible()
    expect(screen.getByText(/Likely mistake: Headroom forgotten/)).toBeVisible()
    expect(onGoalMet).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Serving instances needed (N+2)'))
    await user.type(screen.getByLabelText('Serving instances needed (N+2)'), '10')
    await user.click(screen.getByRole('button', { name: 'Check estimates' }))
    expect(
      within(screen.getByRole('group', { name: 'Serving instances needed (N+2)' })).getByText(
        'Too high'
      )
    ).toBeVisible()

    const revealBtn = screen.getByRole('button', { name: 'Show worked reference calculation' })
    expect(revealBtn).toHaveAttribute('aria-expanded', 'false')
    await user.click(revealBtn)
    const workedSection = screen.getByRole('region', { name: 'Worked reference calculation' })
    expect(workedSection).toHaveTextContent('4.17 Gbps')
    expect(workedSection).toHaveTextContent('Convert bytes to bits')
    await user.click(screen.getByRole('button', { name: 'Hide worked reference calculation' }))
    expect(
      screen.queryByRole('heading', { level: 3, name: 'Worked reference calculation' })
    ).not.toBeInTheDocument()

    const rpsInput = screen.getByLabelText('Peak read requests per second')
    await user.clear(rpsInput)
    await user.type(rpsInput, '3')
    await user.selectOptions(
      screen.getByLabelText('Unit for Peak read requests per second'),
      'kreq/s'
    )

    const bwInput = screen.getByLabelText('Peak egress bandwidth')
    await user.clear(bwInput)
    await user.type(bwInput, '450')
    await user.selectOptions(screen.getByLabelText('Unit for Peak egress bandwidth'), 'MB/s')

    const storageInput = screen.getByLabelText('Replicated storage per year')
    await user.clear(storageInput)
    await user.type(storageInput, '1500')

    const instancesInput = screen.getByLabelText('Serving instances needed (N+2)')
    await user.clear(instancesInput)
    await user.type(instancesInput, '4')

    await user.click(screen.getByRole('button', { name: 'Check estimates' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Goal met: all 4 estimates/)
    expect(screen.getByText('Goal met')).toBeVisible()
    expect(screen.getAllByText('Within tolerance')).toHaveLength(4)
    expect(
      screen.getByRole('heading', { level: 3, name: 'Worked reference calculation' })
    ).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledTimes(1)
    expect(onGoalMet).toHaveBeenCalledWith({
      exerciseId: 'inkwell-image-server',
      seed: 401,
      attempts: 3,
    })
  })

  it('supports clearing inputs and generating seeded variants with new and original numbers', async () => {
    const user = userEvent.setup()
    let seed = 500
    render(
      <CapacityCalculator
        exercise={PUBSUB_BROKER_EXERCISE}
        newSeed={() => {
          seed += 1
          return seed
        }}
      />
    )

    expect(screen.getByText('Variant seed #402')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Original numbers' })).not.toBeInTheDocument()

    const rpsInput = screen.getByLabelText('Peak delivery rate (after fan-out)')
    await user.type(rpsInput, '5000')
    await user.click(screen.getByRole('button', { name: 'Clear inputs' }))
    expect(rpsInput).toHaveValue('')

    await user.click(screen.getByRole('button', { name: 'New numbers' }))
    expect(screen.getByText('Variant seed #501')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Original numbers' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Original numbers' }))
    expect(screen.getByText('Variant seed #402')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Original numbers' })).not.toBeInTheDocument()
  })

  it('is keyboard operable and has zero axe accessibility violations across states', async () => {
    const user = userEvent.setup()
    render(<CapacityCalculator exercise={IMAGE_SERVER_EXERCISE} />)

    expect(await axeViolations()).toEqual([])

    const rpsInput = screen.getByLabelText('Peak read requests per second')
    rpsInput.focus()
    await user.keyboard('abc{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent(/Enter a valid positive number/)
    const rpsGroup = screen.getByRole('group', { name: 'Peak read requests per second' })
    expect(within(rpsGroup).getByText('Invalid')).toBeVisible()
    expect(await axeViolations()).toEqual([])

    await user.clear(rpsInput)
    await user.type(rpsInput, '3472')
    await user.type(screen.getByLabelText('Peak egress bandwidth'), '4.17')
    await user.type(screen.getByLabelText('Replicated storage per year'), '1.64')
    await user.type(screen.getByLabelText('Serving instances needed (N+2)'), '4')
    await user.keyboard('{Enter}')

    expect(screen.getByText('Goal met')).toBeVisible()
    expect(await axeViolations()).toEqual([])
  })
})
