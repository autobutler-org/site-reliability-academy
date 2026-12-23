import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { axeViolations } from '../test/axe'
import { Card, type CardElement } from './Card'
import { Heading } from './Heading'

const ELEMENTS: readonly CardElement[] = ['div', 'section', 'article']

describe('Card', () => {
  it('is a plain container by default', () => {
    render(<Card>Week 1</Card>)

    expect(screen.getByText('Week 1').tagName).toBe('DIV')
  })

  it.each(ELEMENTS)('renders as a %s when asked', (element) => {
    render(<Card as={element}>Week 1</Card>)

    expect(screen.getByText('Week 1').tagName).toBe(element.toUpperCase())
  })

  it('is a list item inside a list', () => {
    render(
      <ul>
        <Card as="li">Week 1</Card>
        <Card as="li">Week 2</Card>
      </ul>
    )

    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('passes its label on, so a section card is a named region', () => {
    render(
      <Card as="section" aria-labelledby="cost">
        <Heading level={2} id="cost">
          What it costs
        </Heading>
      </Card>
    )

    expect(screen.getByRole('region', { name: 'What it costs' })).toBeInTheDocument()
  })

  it('passes axe', async () => {
    render(
      <ul>
        <Card as="li">
          <Heading level={2}>Week 1</Heading>
          <p>Meet the team.</p>
        </Card>
      </ul>
    )

    expect(await axeViolations()).toEqual([])
  })
})
