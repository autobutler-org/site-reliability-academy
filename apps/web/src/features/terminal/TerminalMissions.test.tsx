import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { CONFIG_BAD_LINE, CONFIG_HUNT } from '@sra/engine/terminal/missions'
import { TerminalMissions } from './TerminalMissions'

vi.hoisted(() => {
  // jsdom swaps in its own Uint8Array, which fails just-bash's instanceof checks; restore Node's
  globalThis.Uint8Array = new TextEncoder().encode('').constructor as Uint8ArrayConstructor
})

interface FakeXterm {
  readonly cols: number
  output: string
  focused: boolean
  readonly open: () => void
  readonly write: (data: string) => void
  readonly onData: (listener: (data: string) => void) => { dispose(): void }
  readonly focus: () => void
  readonly dispose: () => void
  readonly type: (data: string) => void
}

const { terminals, fakeXterm } = vi.hoisted(() => {
  const terminals: FakeXterm[] = []
  const fakeXterm = (): FakeXterm => {
    let listener: ((data: string) => void) | undefined
    const terminal: FakeXterm = {
      cols: 80,
      output: '',
      focused: false,
      open: () => {},
      write: (data) => void (terminal.output += data),
      onData: (next) => {
        listener = next
        return { dispose: () => (listener = undefined) }
      },
      focus: () => void (terminal.focused = true),
      dispose: () => {},
      type: (data) => listener?.(data),
    }
    terminals.push(terminal)
    return terminal
  }
  return { terminals, fakeXterm }
})

vi.mock('@xterm/xterm', () => ({
  Terminal: function Terminal() {
    return fakeXterm()
  },
}))

const seeds = () => 7

const counting = () => {
  let next = 0
  return () => ++next
}
const latest = () => terminals.at(-1)!
const goal = () => screen.getByRole('heading', { level: 4 }).parentElement!

describe('TerminalMissions', () => {
  it('opens with the situation and an unmet goal, then hints, then Show me', async () => {
    const user = userEvent.setup()
    render(<TerminalMissions missions={[CONFIG_HUNT, CONFIG_BAD_LINE]} newSeed={seeds} />)
    expect(screen.getByRole('heading', { level: 3, name: 'Find the real config' })).toBeVisible()
    expect(screen.getByText('Kai Nakamura')).toBeVisible()
    await waitFor(() => expect(goal()).toHaveTextContent('Nothing at ~/handoff/billing.conf yet'))
    expect(goal()).toHaveTextContent('Not yet:')

    await user.click(screen.getByRole('button', { name: 'Get a hint' }))
    expect(screen.getByRole('list', { name: 'Hints' })).toHaveTextContent('Which one does the')
    await user.click(screen.getByRole('button', { name: 'Get a hint' }))
    expect(
      within(screen.getByRole('list', { name: 'Hints' })).getAllByRole('listitem')
    ).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Show me' }))
    expect(latest().output).toContain('# the service file names the config billing loads')
    expect(latest().output).toContain('cat /etc/inkwell/services/billing')
    expect(latest().focused).toBe(true)

    expect(latest().output).not.toContain('config = /srv/')
    await act(async () => latest().type('\r'))
    await waitFor(() => expect(latest().output).toContain('config = /srv/'))
    await user.click(screen.getByRole('button', { name: 'Show me' }))
    await act(async () => latest().type('\r'))

    await waitFor(() => expect(goal()).toHaveTextContent("It's the config billing actually loads"))
    expect(screen.getByRole('heading', { level: 4, name: 'Solved' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Show me' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Find the real config.*solved/ })).toBeVisible()
    expect(screen.getByText(/Hints used: 4/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Reset this box' }))
    await waitFor(() => expect(goal()).toHaveTextContent('Nothing at ~/handoff/billing.conf yet'))
    expect(screen.getByRole('button', { name: /\(solved\)/ })).toBeVisible()

    await user.click(screen.getByRole('button', { name: /Fix the one bad line/ }))
    expect(screen.getByRole('heading', { level: 3, name: 'Fix the one bad line' })).toBeVisible()
    await waitFor(() => expect(goal()).toHaveTextContent('still broken'))
  })

  it('learner-typed commands count, and a different box starts a new shell', async () => {
    const user = userEvent.setup()
    render(<TerminalMissions missions={[CONFIG_HUNT]} newSeed={counting()} />)
    await waitFor(() => expect(goal()).toHaveTextContent('Nothing at'))
    await act(async () => latest().type('mkdir ~/handoff && echo nope > ~/handoff/billing.conf\r'))
    await waitFor(() => expect(goal()).toHaveTextContent('byte for byte'))

    const before = terminals.length
    await user.click(screen.getByRole('button', { name: 'Try a different box' }))
    await waitFor(() => expect(goal()).toHaveTextContent('Nothing at'))
    expect(terminals.length).toBe(before + 1)
    expect(screen.queryByRole('button', { name: 'Next mission' })).not.toBeInTheDocument()
  })
})
