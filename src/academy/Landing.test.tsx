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
        <Route path="/course/:trackId" element={<h1>Course destination</h1>} />
        <Route path="/lesson/:lessonId" element={<h1>Lesson destination</h1>} />
        <Route path="/progress" element={<h1>Progress destination</h1>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('Landing', () => {
  it('keeps the existing cost section first and unchanged', () => {
    renderLanding()
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings[0]).toBe('What it costs')

    const costRegion = screen.getByRole('region', { name: 'What it costs' })
    expect(within(costRegion).getByText(/The course is free/)).toBeInTheDocument()
    expect(within(costRegion).getByText(/academy never takes/)).toBeInTheDocument()
    expect(within(costRegion).getByText(/under \$100/)).toBeInTheDocument()
    expect(
      within(costRegion).getByText(/You can finish without paying anything/)
    ).toBeInTheDocument()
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
    expect(
      within(how).getByRole('heading', { level: 3, name: 'Bring your own AI assistant' })
    ).toBeInTheDocument()
    expect(
      within(how).getByRole('heading', { level: 3, name: 'The browser first, then the cloud' })
    ).toBeInTheDocument()
  })

  it('sends each kind of visitor to the right place without sign-in', () => {
    renderLanding()
    expect(screen.getByText(/No sign-in required/)).toBeInTheDocument()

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

  it('navigates when a visitor clicks a route link', async () => {
    const user = userEvent.setup()
    renderLanding()

    await user.click(screen.getByRole('link', { name: 'Open your progress' }))
    expect(
      screen.getByRole('heading', { level: 1, name: 'Progress destination' })
    ).toBeInTheDocument()
  })

  it('passes axe', async () => {
    renderLanding()
    expect(await axeViolations()).toEqual([])
  })
})
