import { loadOutline } from '@sra/content/outline'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { COURSE } from '../course'
import { emptyProgress } from '../progress/progress'
import { ProgressProvider } from '../progress/react'
import { createProgressStore } from '../progress/store'
import { axeViolations } from '../test/axe'
import { PortfolioPage } from './PortfolioPage'

describe('PortfolioPage', () => {
  it('shows empty entries and provides a Markdown export action', () => {
    const store = createProgressStore({
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    expect(emptyProgress().lessons).toEqual({})
    expect(COURSE.tracks.length).toBeGreaterThan(0)
    render(
      <ProgressProvider store={store}>
        <MemoryRouter>
          <PortfolioPage />
        </MemoryRouter>
      </ProgressProvider>
    )
    expect(screen.getByRole('heading', { name: 'Your portfolio' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export portfolio' })).toBeInTheDocument()
    expect(screen.getAllByText(/Artifact is made outside the site/).length).toBeGreaterThan(0)
  })

  it('links to the review of every act, where the commit-backed artifacts are listed', () => {
    const store = createProgressStore({
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    const outline = loadOutline()
    if (outline.kind !== 'ok') throw new Error('Expected the outline to load')
    render(
      <ProgressProvider store={store}>
        <MemoryRouter>
          <PortfolioPage />
        </MemoryRouter>
      </ProgressProvider>
    )

    const reviews = within(screen.getByRole('region', { name: 'Act reviews' }))
    expect(reviews.getAllByRole('link')).toHaveLength(outline.value.acts.length)
    for (const act of outline.value.acts) {
      expect(
        reviews.getByRole('link', { name: `Act ${act.number} review: ${act.title}` })
      ).toHaveAttribute('href', `/acts/${act.id}/review`)
    }
  })

  it('leaves the act reviews out when there are no acts, and keeps every portfolio entry', async () => {
    const store = createProgressStore({
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    render(
      <ProgressProvider store={store}>
        <MemoryRouter>
          <PortfolioPage acts={[]} />
        </MemoryRouter>
      </ProgressProvider>
    )

    expect(screen.queryByRole('region', { name: 'Act reviews' })).not.toBeInTheDocument()
    expect(screen.getAllByText(/Artifact is made outside the site/).length).toBeGreaterThan(0)
    expect(await axeViolations()).toEqual([])
  })

  it('exports the Markdown portfolio content', () => {
    const store = createProgressStore({
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:portfolio')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    render(
      <ProgressProvider store={store}>
        <MemoryRouter>
          <PortfolioPage />
        </MemoryRouter>
      </ProgressProvider>
    )
    screen.getByRole('button', { name: 'Export portfolio' }).click()
    expect(createUrl).toHaveBeenCalled()
    expect(click).toHaveBeenCalled()
  })
})
