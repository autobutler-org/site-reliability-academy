import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { IMAGE_SERVER_WORKSHOP } from '@sra/engine/capacity/scenarios'
import { axeViolations } from '../../test/axe'
import { CapacityWorkshopPlayer } from './CapacityWorkshopPlayer'

describe('CapacityWorkshopPlayer', () => {
  it('walks through all 7 NALSD steps, flags a wrong sum and fixes it, reaches goal met, and stays accessible', async () => {
    const user = userEvent.setup()
    const onGoalMet = vi.fn()
    render(<CapacityWorkshopPlayer workshop={IMAGE_SERVER_WORKSHOP} onGoalMet={onGoalMet} />)

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Inkwell Media: Non-Abstract Large System Design',
      })
    ).toBeVisible()
    expect(screen.getByText('Headroom 3-zone (lose 1)')).toBeVisible()
    expect(screen.getByText(/Google SRE Classroom: Distributed Image Server/)).toBeVisible()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText(/Choose an option before checking your answer/)).toBeVisible()

    await user.click(screen.getByRole('radio', { name: /100% uptime/ }))
    await user.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText('Reconsider')).toBeVisible()
    expect(screen.getByText(/100% uptime leaves zero error budget/)).toBeVisible()

    await user.click(screen.getByRole('radio', { name: /99\.9% availability/ }))
    await user.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText('Sound design')).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: 'Next step: A design that works on one machine' })
    )

    expect(screen.getByLabelText('Single-machine architecture diagram')).toBeVisible()
    await user.click(screen.getByRole('radio', { name: /four concrete walls/ }))
    await user.click(screen.getByRole('button', { name: 'Check answer' }))
    await user.click(
      screen.getByRole('button', { name: 'Next step: Scale peak requests per second' })
    )

    const rpsInput = screen.getByLabelText('Peak read requests per second')
    await user.type(rpsInput, '868')
    await user.click(screen.getByRole('button', { name: 'Check estimate' }))
    expect(screen.getByText(/Likely mistake: Average used instead of peak/)).toBeVisible()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Show worked reference calculation' }))
    expect(screen.getByRole('article', { name: 'Worked reference calculation' })).toHaveTextContent(
      '2,604 req/s'
    )

    await user.clear(rpsInput)
    await user.type(rpsInput, '2604')
    await user.click(screen.getByRole('button', { name: 'Check estimate' }))
    expect(screen.getByText('Within tolerance')).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: 'Next step: Scale annual storage with replication' })
    )

    await user.type(screen.getByLabelText('Replicated storage per year'), '1.31')
    await user.click(screen.getByRole('button', { name: 'Check estimate' }))
    await user.click(screen.getByRole('button', { name: 'Next step: Scale peak egress bandwidth' }))

    await user.type(screen.getByLabelText('Peak egress bandwidth'), '4.17')
    await user.click(screen.getByRole('button', { name: 'Check estimate' }))
    await user.click(
      screen.getByRole('button', { name: 'Next step: Size machines for a lost failure domain' })
    )

    const fleetInput = screen.getByLabelText(
      'Serving machines across 3 zones (survive 1 lost zone)'
    )
    await user.type(fleetInput, '4')
    await user.click(screen.getByRole('button', { name: 'Check estimate' }))
    expect(screen.getByText(/Likely mistake: Headroom forgotten/)).toBeVisible()

    await user.clear(fleetInput)
    await user.type(fleetInput, '6')
    await user.click(screen.getByRole('button', { name: 'Check estimate' }))
    await user.click(
      screen.getByRole('button', {
        name: 'Next step: What breaks first and what it costs to fix',
      })
    )

    const summaryTable = screen.getByRole('table', { name: /Sized architecture summary/ })
    expect(summaryTable).toHaveTextContent('2,604 req/s')
    expect(summaryTable).toHaveTextContent('1.31 PB')
    expect(summaryTable).toHaveTextContent('4.17 Gbps')
    expect(summaryTable).toHaveTextContent('6 instances')

    await user.click(screen.getByRole('radio', { name: /adding a CDN cuts origin egress/ }))
    await user.click(screen.getByRole('button', { name: 'Check answer' }))

    expect(screen.getByText('Goal met')).toBeVisible()
    expect(onGoalMet).toHaveBeenCalledTimes(1)
    expect(onGoalMet).toHaveBeenCalledWith({ workshopId: 'inkwell-media-nalsd', seed: 425 })
    expect(await axeViolations()).toEqual([])
  }, 30_000)

  it('reseeds numbers on retry and restores original numbers', async () => {
    const user = userEvent.setup()
    let seed = 700
    render(
      <CapacityWorkshopPlayer
        workshop={IMAGE_SERVER_WORKSHOP}
        newSeed={() => {
          seed += 1
          return seed
        }}
      />
    )

    expect(screen.getByText('Variant seed #425')).toBeVisible()
    const nav = screen.getByRole('navigation', { name: 'Workshop steps' })
    await user.click(within(nav).getByRole('button', { name: /3\. Scale peak requests/ }))
    expect(screen.getByRole('table', { name: /Givens for Scale peak requests/ })).toHaveTextContent(
      '3 million / day'
    )

    await user.click(screen.getByRole('button', { name: 'New numbers' }))
    expect(screen.getByText('Variant seed #701')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Original numbers' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Original numbers' }))
    expect(screen.getByText('Variant seed #425')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Original numbers' })).not.toBeInTheDocument()
  })
})
