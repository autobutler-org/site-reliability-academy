import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { axeViolations } from '../test/axe'
import { Heading, type HeadingLevel } from './Heading'

const LEVELS: readonly HeadingLevel[] = [1, 2, 3, 4]

describe('Heading', () => {
  it.each(LEVELS)('renders a level %i heading', (level) => {
    render(<Heading level={level}>Latency</Heading>)

    expect(screen.getByRole('heading', { name: 'Latency', level })).toBeInTheDocument()
  })

  it('sizes by level unless a size is given, without changing the level', () => {
    render(
      <>
        <Heading level={1}>Page</Heading>
        <Heading level={2}>Section</Heading>
        <Heading level={2} size="xl">
          Loud section
        </Heading>
      </>
    )

    const page = screen.getByRole('heading', { name: 'Page' })
    const section = screen.getByRole('heading', { name: 'Section' })
    const loud = screen.getByRole('heading', { name: 'Loud section', level: 2 })
    expect(section.className).not.toBe(page.className)
    expect(loud.className).toBe(page.className)
  })

  it('takes an id, so a region can be labeled by it', () => {
    render(
      <section aria-labelledby="week-1">
        <Heading level={2} id="week-1">
          Week 1
        </Heading>
      </section>
    )

    expect(screen.getByRole('region', { name: 'Week 1' })).toBeInTheDocument()
  })

  it('passes axe', async () => {
    render(
      <>
        <Heading level={1}>Site Reliability Academy</Heading>
        <Heading level={2}>Phase 1</Heading>
        <Heading level={3}>Week 1</Heading>
        <Heading level={4}>Reading</Heading>
      </>
    )

    expect(await axeViolations()).toEqual([])
  })
})
