import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { axeViolations } from '../test/axe'
import { Badge, type BadgeTone } from './Badge'

const TONES: readonly BadgeTone[] = ['neutral', 'accent', 'success', 'danger']

describe('Badge', () => {
  it('shows its text, which carries the meaning without the color', () => {
    render(<Badge tone="success">Complete</Badge>)

    expect(screen.getByText('Complete')).toBeInTheDocument()
  })

  it('styles each tone differently', () => {
    render(
      <>
        {TONES.map((tone) => (
          <Badge key={tone} tone={tone}>
            {tone}
          </Badge>
        ))}
      </>
    )

    const classNames = TONES.map((tone) => screen.getByText(tone).className)
    expect(new Set(classNames).size).toBe(TONES.length)
  })

  it('is neutral by default', () => {
    render(
      <>
        <Badge>Default</Badge>
        <Badge tone="neutral">Neutral</Badge>
      </>
    )

    expect(screen.getByText('Default').className).toBe(screen.getByText('Neutral').className)
  })

  it('passes axe', async () => {
    render(
      <p>
        Week 1 <Badge tone="accent">In the browser</Badge> <Badge tone="danger">Overdue</Badge>
      </p>
    )

    expect(await axeViolations()).toEqual([])
  })
})
