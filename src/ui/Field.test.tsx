import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { axeViolations } from '../test/axe'
import { Field } from './Field'

describe('Field', () => {
  it('labels its input', () => {
    render(<Field label="Service name" />)

    const input = screen.getByRole('textbox', { name: 'Service name' })
    expect(input).not.toHaveAttribute('aria-describedby')
    expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('describes the input with its hint', () => {
    render(<Field label="Service name" hint="Lowercase, no spaces." />)

    expect(screen.getByRole('textbox', { name: 'Service name' })).toHaveAccessibleDescription(
      'Lowercase, no spaces.'
    )
  })

  it('marks the input invalid and describes it with the hint and the error', () => {
    render(<Field label="Service name" hint="Lowercase, no spaces." error="Enter a name." />)

    const input = screen.getByRole('textbox', { name: 'Service name' })
    expect(input).toBeInvalid()
    expect(input).toHaveAccessibleDescription('Lowercase, no spaces. Enter a name.')
  })

  it('passes input props through and reports typing', async () => {
    const onChange = vi.fn()
    render(<Field label="Copies" type="number" required value="" onChange={onChange} />)

    const input = screen.getByRole('spinbutton', { name: 'Copies' })
    await userEvent.type(input, '3')

    expect(input).toBeRequired()
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('gives two fields on a page their own labels', () => {
    render(
      <>
        <Field label="Service name" />
        <Field label="Owner" />
      </>
    )

    expect(screen.getByRole('textbox', { name: 'Owner' })).not.toBe(
      screen.getByRole('textbox', { name: 'Service name' })
    )
  })

  it('passes axe', async () => {
    render(
      <form aria-label="New service">
        <Field label="Service name" hint="Lowercase, no spaces." />
        <Field label="Owner" error="Enter an owner." />
      </form>
    )

    expect(await axeViolations()).toEqual([])
  })
})
