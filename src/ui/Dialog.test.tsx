import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { axeViolations } from '../test/axe'
import { Button } from './Button'
import { Dialog } from './Dialog'

function renderDialog(open: boolean, onClose = vi.fn()) {
  const ui = (isOpen: boolean) => (
    <Dialog open={isOpen} onClose={onClose} title="Reset progress?">
      <p>This clears every lesson you have finished.</p>
      <Button variant="danger">Reset</Button>
    </Dialog>
  )
  const { rerender } = render(ui(open))
  return { onClose, setOpen: (isOpen: boolean) => rerender(ui(isOpen)) }
}

describe('Dialog', () => {
  it('shows nothing while closed', () => {
    renderDialog(false)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('This clears every lesson you have finished.')).toBeNull()
  })

  it('opens as a modal named by its title', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    renderDialog(true)

    expect(showModal).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog', { name: 'Reset progress?' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Reset progress?', level: 2 })).toBeInTheDocument()
    showModal.mockRestore()
  })

  it('opens and closes as its open prop changes, without calling onClose itself', () => {
    const { onClose, setOpen } = renderDialog(false)

    setOpen(true)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    setOpen(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('asks to close from its Close button', async () => {
    const { onClose } = renderDialog(true)

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks to close on Escape, and leaves closing to its owner', () => {
    const { onClose } = renderDialog(true)
    const cancel = new Event('cancel', { cancelable: true })

    fireEvent(screen.getByRole('dialog'), cancel)

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(cancel.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('asks to close on a click on the backdrop, and not on a click inside', async () => {
    const { onClose } = renderDialog(true)

    await userEvent.click(screen.getByText('This clears every lesson you have finished.'))
    expect(onClose).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('tells its owner when the browser closes it', () => {
    const { onClose } = renderDialog(true)

    screen.getByRole<HTMLDialogElement>('dialog').close()

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('passes axe', async () => {
    renderDialog(true)

    expect(await axeViolations()).toEqual([])
  })
})
