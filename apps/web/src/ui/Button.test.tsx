import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { axeViolations } from '../test/axe'
import { Button } from './Button'

describe('Button', () => {
  it('is a button that does not submit a form unless asked to', () => {
    render(<Button>Save</Button>)

    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button')
  })

  it('submits when its type says so', () => {
    render(<Button type="submit">Send</Button>)

    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('type', 'submit')
  })

  it('is pressed from the keyboard', async () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Save</Button>)

    await userEvent.tab()
    await userEvent.keyboard('{Enter}')

    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('does nothing while disabled', async () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Save
      </Button>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(onClick).not.toHaveBeenCalled()
  })

  it('styles each variant and size differently', () => {
    render(
      <>
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="danger">Danger</Button>
        <Button size="small">Small</Button>
      </>
    )

    const classNames = screen.getAllByRole('button').map((button) => button.className)
    expect(new Set(classNames).size).toBe(4)
  })

  it('passes axe', async () => {
    render(
      <>
        <Button>Save</Button>
        <Button variant="secondary" size="small">
          Cancel
        </Button>
        <Button variant="danger" disabled>
          Reset
        </Button>
      </>
    )

    expect(await axeViolations()).toEqual([])
  })
})
