import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { COURSE } from '../course'
import { emptyProgress } from '../progress/progress'
import { ProgressProvider } from '../progress/react'
import { createProgressStore } from '../progress/store'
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
