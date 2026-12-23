import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'

import { axeViolations } from '../test/axe'
import { Landing } from './Landing'

function renderLanding() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/acts" element={<h1>Acts destination</h1>} />
        <Route path="/course/:trackId" element={<h1>Course destination</h1>} />
        <Route path="/lesson/:lessonId" element={<h1>Lesson destination</h1>} />
        <Route path="/progress" element={<h1>Progress destination</h1>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('Landing', () => {
  it('describes free-to-start browser access, bring-your-own AI, and real clusters without legacy payment claims', () => {
    renderLanding()
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings[0]).toBe('Free to start')

    const startFree = screen.getByRole('region', { name: 'Free to start' })
    expect(within(startFree).getByText(/browser experience is free to start/i)).toBeInTheDocument()
    expect(
      within(startFree).getByText(/Bring your own AI for learning and building/i)
    ).toBeInTheDocument()
    expect(
      within(startFree).getByText(/AI stays turned off during module outages and act finals/i)
    ).toBeInTheDocument()
    expect(screen.queryByText(/academy never takes payment/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/weeks 1–26/i)).not.toBeInTheDocument()
  })

  it('describes acts of modules, outages without AI, bring your own AI, and browser to cloud', () => {
    renderLanding()
    const how = screen.getByRole('region', { name: 'How the course works' })
    expect(
      within(how).getByRole('heading', {
        level: 3,
        name: 'Acts of modules, each ending in an outage',
      })
    ).toBeInTheDocument()
    expect(within(how).getByText(/without an AI assistant/)).toBeInTheDocument()
    expect(within(how).getByText(/debrief and postmortem/)).toBeInTheDocument()
    expect(
      within(how).getByRole('heading', { level: 3, name: 'Bring your own AI assistant' })
    ).toBeInTheDocument()
    expect(
      within(how).getByRole('heading', { level: 3, name: 'The browser first, then the cloud' })
    ).toBeInTheDocument()
  })

  it('links prominently to Acts and Modules as well as the preserved tracks and progress', () => {
    renderLanding()
    expect(screen.getByText(/no sign-in required/i)).toBeInTheDocument()

    const acts = screen.getByRole('region', { name: 'Acts and Modules' })
    expect(within(acts).getByRole('link', { name: 'Explore Acts and Modules' })).toHaveAttribute(
      'href',
      '/acts'
    )

    const practitioner = screen.getByRole('region', { name: 'Practitioner' })
    expect(within(practitioner).getByRole('link', { name: 'Start week 1' })).toHaveAttribute(
      'href',
      '/lesson/inkwell-boxes?track=practitioner'
    )
    expect(within(practitioner).getByRole('link', { name: 'See the whole track' })).toHaveAttribute(
      'href',
      '/course/practitioner'
    )

    const everyone = screen.getByRole('region', { name: 'Reliability for Everyone' })
    expect(within(everyone).getByRole('link', { name: 'Start module 1' })).toHaveAttribute(
      'href',
      '/lesson/inkwell-boxes?track=everyone'
    )
    expect(within(everyone).getByRole('link', { name: 'See the whole track' })).toHaveAttribute(
      'href',
      '/course/everyone'
    )

    const returning = screen.getByRole('region', { name: 'Already started?' })
    expect(within(returning).getByRole('link', { name: 'Open your progress' })).toHaveAttribute(
      'href',
      '/progress'
    )
  })

  it('navigates when a visitor clicks Acts and Modules or progress links', async () => {
    const user = userEvent.setup()
    renderLanding()

    await user.click(screen.getByRole('link', { name: 'Explore Acts and Modules' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Acts destination' })).toBeInTheDocument()
  })

  it('passes axe', async () => {
    renderLanding()
    expect(await axeViolations()).toEqual([])
  })
})
