import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { INKWELL_PATH } from '@sra/engine/netpath'
import { FOLLOW_THE_PACKET } from '@sra/engine/netpath/scenarios'
import { PathExplorer, PathPlacement } from './PathExplorer'

const SCENARIOS = FOLLOW_THE_PACKET.scenarios

function renderExplorer() {
  const user = userEvent.setup()
  render(<PathExplorer model={INKWELL_PATH} set={FOLLOW_THE_PACKET} newSeed={() => 4242} />)
  return user
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const hop = (id: string) =>
  within(screen.getByRole('list', { name: "Inkwell's request path" }))
    .getAllByRole('listitem')
    .find((item) => item.querySelector('strong')?.textContent === id)!
const cards = () => screen.getAllByRole('article').map((card) => card.getAttribute('aria-label'))

async function place(user: ReturnType<typeof userEvent.setup>, id: string) {
  await user.click(screen.getByRole('radio', { name: new RegExp(`^${id}:`) }))
  await user.click(button('Place it here'))
}

describe('PathExplorer', () => {
  it('opens on the first scenario with what it gives, and nothing that names the fault', () => {
    renderExplorer()
    expect(screen.getByRole('heading', { level: 3, name: '1. Something went wrong' })).toBeVisible()
    expect(screen.getByText('Taylor Brooks')).toBeVisible()
    expect(cards()).toEqual(['What users report', 'What changed'])
    expect(screen.getByRole('article', { name: 'What users report' })).toHaveTextContent(
      'Team-plan customersOpening the editorInkwell\'s own page: "Something went wrong"'
    )
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('0 of 10 scenarios solved.')
    expect(button('Place it here')).toBeDisabled()
    expect(screen.queryByText(/bug in the app/)).not.toBeInTheDocument()
  })

  it('answers a wrong placement with a reason, then takes the right hop and the right kind', async () => {
    const user = renderExplorer()
    await place(user, 'database')
    expect(screen.getByRole('list', { name: 'Placements so far' })).toHaveTextContent(
      "Not the database. Its CPU is up, but it's up the same at this hour yesterday: the backup."
    )

    await user.click(within(hop('web')).getByRole('button', { name: 'Log' }))
    expect(within(hop('web')).getByRole('button', { name: 'Log' })).toBeDisabled()
    expect(screen.getByRole('article', { name: 'web log' })).toHaveTextContent(
      "TypeError: Cannot read properties of undefined (reading 'seats')"
    )
    await user.click(within(hop('database')).getByRole('button', { name: 'Dashboard' }))
    const database = screen.getByRole('article', { name: 'Database dashboard' })
    expect(within(database).getByRole('img', { name: 'CPU over the last hour' })).toBeVisible()
    expect(database).toHaveTextContent('Connections in use: 20 of 100')

    await place(user, 'web')
    expect(screen.getByText('Right: it is on web.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Place it here' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'It has more work than it can do' }))
    await user.click(button('That is what failed'))
    expect(screen.getByRole('list', { name: 'Answers so far' })).toHaveTextContent(
      'An overloaded web is slow, for everyone.'
    )
    await user.click(screen.getByRole('radio', { name: 'A bug in the app is returning errors' }))
    await user.click(button('That is what failed'))

    const wrapUp = screen.getByRole('region', { name: 'Wrap-up' })
    expect(wrapUp).toHaveTextContent('Solved: web, a bug in the app is returning errors')
    expect(wrapUp).toHaveTextContent('Read who generated an error before you read what it says.')
    expect(wrapUp).toHaveTextContent(
      'This attempt: 2 observations opened, 0 hints, 1 wrong placement.'
    )
    expect(button(/1\. Something went wrong \(solved\)/)).toBeVisible()
    expect(screen.getByText('1 of 10 scenarios solved.')).toBeVisible()

    await user.click(button('Play it with new numbers'))
    expect(cards()).toEqual(['What users report', 'What changed'])
    await place(user, 'web')
    await user.click(screen.getByRole('radio', { name: 'A bug in the app is returning errors' }))
    await user.click(button('That is what failed'))
    expect(screen.getByRole('region', { name: 'Wrap-up' })).toHaveTextContent(
      'Your earlier attempts at this scenario:2 observations opened, 0 hints, 1 wrong placement'
    )
    await user.click(button('Play it again'))
    expect(screen.getByText('1 of 10 scenarios solved.')).toBeVisible()
    expect(button('Place it here')).toBeVisible()
  })

  it('runs a command picked from menus, shown as it would be typed', async () => {
    const user = renderExplorer()
    await user.click(button(/5\. More and more people/))
    await user.selectOptions(screen.getByLabelText('Command'), 'dig')
    await user.selectOptions(screen.getByLabelText('From'), 'probe-eu')
    expect(screen.getByText('Runs: dig inkwell.example, from a probe in eu')).toBeVisible()
    await user.click(button('Run'))
    expect(
      screen.getByRole('article', { name: 'dig inkwell.example, from a probe in eu' })
    ).toHaveTextContent('$ dig inkwell.example')
    expect(button('Run')).toBeDisabled()
    expect(screen.getByText(/^Already run:/)).toBeVisible()

    await user.selectOptions(screen.getByLabelText('Command'), 'curl')
    await user.selectOptions(screen.getByLabelText('Target'), 'web-1/healthz')
    expect(screen.getByLabelText('From')).toHaveValue('inside')
    await user.click(button('Run'))
    expect(cards().at(-1)).toBe(
      "curl -v http://10.0.1.11:8080/healthz, from a shell inside Inkwell's network"
    )

    await place(user, 'dns')
    await user.click(screen.getByRole('radio', { name: 'The record points at the wrong address' }))
    await user.click(button('That is what failed'))
    expect(screen.getByRole('region', { name: 'Wrap-up' })).not.toHaveTextContent(
      'before the evidence was in'
    )
  })

  it('says so when a right placement came before the evidence', async () => {
    const user = renderExplorer()
    await user.click(button(/10\. Maplewood/))
    expect(screen.getByLabelText('From')).toHaveTextContent('Maplewood')
    await place(user, 'client')
    await user.click(
      screen.getByRole('radio', { name: "The user's network blocks the connection" })
    )
    await user.click(button('That is what failed'))
    expect(screen.getByRole('region', { name: 'Wrap-up' })).toHaveTextContent(
      'You placed it before the evidence was in: DNS and the edge still fit what you had opened. "Edge dashboard, by region" would have settled it.'
    )
    expect(screen.queryByRole('button', { name: 'Next scenario' })).not.toBeInTheDocument()
  })

  it('gives three hints, the second with a button that opens what it names', async () => {
    const user = renderExplorer()
    await user.click(button('Get a hint'))
    const hints = () => within(screen.getByRole('list', { name: 'Hints' })).getAllByRole('listitem')
    expect(hints()[0]).toHaveTextContent('Who made the error page these users are looking at?')
    await user.click(button('Get a hint'))
    await user.click(button('Open it'))
    expect(cards()).toContain('web log')
    expect(button('Open it')).toBeDisabled()
    await user.click(button('Get a hint'))
    expect(hints()).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Get a hint' })).not.toBeInTheDocument()
    expect(button('Show me')).toBeVisible()
  })

  it('completes the whole lesson with Show me, scenario after scenario', async () => {
    const user = renderExplorer()
    for (const [index, s] of SCENARIOS.entries()) {
      expect(
        screen.getByRole('heading', { level: 3, name: `${index + 1}. ${s.title}` })
      ).toBeVisible()
      for (let rung = 0; rung < 3; rung++) await user.click(button('Get a hint'))
      await user.click(button('Show me'))
      const wrapUp = screen.getByRole('region', { name: 'Wrap-up' })
      expect(wrapUp).toHaveTextContent(/^Shown: /)
      expect(wrapUp).toHaveTextContent('3 hints, 0 wrong placements, shown the answer.')
      expect(cards().length).toBeGreaterThan(s.given.length)
      if (index < SCENARIOS.length - 1) await user.click(button('Next scenario'))
    }
    expect(screen.getByText(/^All 10 scenarios solved\./)).toBeVisible()
  }, 30_000)
})

describe('PathPlacement', () => {
  const scenario = SCENARIOS.find((s) => s.id === 'no-healthy-upstream')!

  function renderPlacement() {
    const onResult = vi.fn()
    render(
      <PathPlacement
        model={INKWELL_PATH}
        scenario={scenario}
        seed={2 ** 31 + 9}
        number={2}
        onResult={onResult}
      />
    )
    return { user: userEvent.setup(), onResult }
  }

  it('plays the scenario with everything to look at, and no hints, Show me or replay', async () => {
    const { user, onResult } = renderPlacement()
    expect(screen.getByRole('heading', { level: 3, name: '2. A plain white 503' })).toBeVisible()
    await user.click(within(hop('lb')).getByRole('button', { name: 'Targets' }))
    expect(cards()).toContain('Load balancer targets')
    expect(screen.queryByRole('button', { name: 'Get a hint' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show me' })).not.toBeInTheDocument()
    expect(onResult).not.toHaveBeenCalled()
  })

  it('passes on the right hop and the right kind, first time', async () => {
    const { user, onResult } = renderPlacement()
    await place(user, 'lb')
    expect(onResult).not.toHaveBeenCalled()
    await user.click(screen.getByRole('radio', { name: INKWELL_PATH.kinds.healthCheckWrong }))
    await user.click(button('That is what failed'))
    expect(onResult).toHaveBeenCalledExactlyOnceWith(true)
    expect(screen.queryByRole('region', { name: 'Wrap-up' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Play it/ })).not.toBeInTheDocument()
  })

  it('fails on one wrong hop', async () => {
    const { user, onResult } = renderPlacement()
    await place(user, 'web')
    expect(onResult).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('fails on the right hop with the wrong kind', async () => {
    const { user, onResult } = renderPlacement()
    await place(user, 'lb')
    await user.click(screen.getByRole('radio', { name: INKWELL_PATH.kinds.timeoutTooShort }))
    await user.click(button('That is what failed'))
    expect(onResult).toHaveBeenCalledExactlyOnceWith(false)
  })
})
