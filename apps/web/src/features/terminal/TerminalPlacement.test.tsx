import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { CONFIG_HUNT } from '@sra/engine/terminal/missions'
import { TerminalPlacement } from './TerminalPlacement'

vi.hoisted(() => {
  // jsdom swaps in its own Uint8Array, which fails just-bash's instanceof checks; restore Node's
  globalThis.Uint8Array = new TextEncoder().encode('').constructor as Uint8ArrayConstructor
})

const { terminals } = vi.hoisted(() => ({
  terminals: [] as { output: string; type: (data: string) => void }[],
}))

vi.mock('@xterm/xterm', () => ({
  Terminal: function Terminal() {
    let listener: ((data: string) => void) | undefined
    const terminal = {
      cols: 80,
      output: '',
      open: () => {},
      write: (data: string) => void (terminal.output += data),
      onData: (next: (data: string) => void) => {
        listener = next
        return { dispose: () => (listener = undefined) }
      },
      focus: () => {},
      dispose: () => {},
      type: (data: string) => listener?.(data),
    }
    terminals.push(terminal)
    return terminal
  },
}))

const SEED = 2 ** 31 + 7
const check = () => screen.getByRole('button', { name: 'Check my work' })

async function renderPlacement() {
  const onResult = vi.fn()
  render(<TerminalPlacement mission={CONFIG_HUNT} seed={SEED} onResult={onResult} />)
  await waitFor(() => expect(check()).toBeEnabled())
  return onResult
}

const fact = (name: string) => String(CONFIG_HUNT.seed(SEED).facts[name])
const prompts = () => terminals.at(-1)!.output.split('user@inkwell').length

async function run(command: string) {
  const before = prompts()
  await act(async () => terminals.at(-1)!.type(`${command}\r`))
  await waitFor(() => expect(prompts()).toBeGreaterThan(before))
}

describe('TerminalPlacement', () => {
  it('gives the messages and a terminal, with no goal ticks, hints, Show me or second box', async () => {
    await renderPlacement()
    expect(screen.getByRole('heading', { level: 3, name: 'Find the real config' })).toBeVisible()
    expect(screen.getByText('Kai Nakamura')).toBeVisible()
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Check my work',
    ])
    expect(screen.queryByText(/Nothing at/)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 4 })).not.toBeInTheDocument()
  })

  it('passes when the box is left as the mission asks', async () => {
    const onResult = await renderPlacement()
    await run(`mkdir -p ~/handoff && cp ${fact('live')} ~/handoff/`)
    await userEvent.click(check())
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true))
    expect(onResult).toHaveBeenCalledTimes(1)
  })

  it('fails on the one check when nothing was done', async () => {
    const onResult = await renderPlacement()
    await userEvent.click(check())
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false))
  })

  it('fails when the wrong file was handed over', async () => {
    const onResult = await renderPlacement()
    await run(`mkdir -p ~/handoff && cp ${fact('bak')} ~/handoff/billing.conf`)
    await userEvent.click(check())
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false))
  })
})
