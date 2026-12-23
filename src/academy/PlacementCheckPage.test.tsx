import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { INKWELL_PATH, type FaultKind, type HopId } from '@sra/engine/netpath'
import { groupStatus, lessonStatus, placeOut, setComplete } from '../progress/progress'
import { PLACED_OUT_REASON } from '../progress/portfolio'
import { createProgressStore, type StorageLike } from '../progress/store'
import { COURSE, findUnit } from '../course'
import { App } from './App'

vi.hoisted(() => {
  // jsdom swaps in its own Uint8Array, which fails just-bash's instanceof checks; restore Node's
  globalThis.Uint8Array = new TextEncoder().encode('').constructor as Uint8ArrayConstructor
})

vi.mock('@xterm/xterm', () => ({
  Terminal: function Terminal() {
    return {
      cols: 80,
      open: () => {},
      write: () => {},
      onData: () => ({ dispose: () => {} }),
      focus: () => {},
      dispose: () => {},
    }
  },
}))

const NOW = new Date('2026-12-22T09:00:00.000Z')
const WEEK_6 = '#/placement/week-06?track=practitioner'
const ANSWERS: readonly (readonly [string, HopId, FaultKind])[] = [
  ['A plain white 503', 'lb', 'healthCheckWrong'],
  ['The old price', 'edge', 'staleCache'],
  ['Checkout spins', 'billing', 'slow'],
]

function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function renderAt(hash: string) {
  window.location.hash = hash
  const store = createProgressStore(memoryStorage())
  render(<App store={store} />)
  return { store, user: userEvent.setup() }
}

async function answer(user: ReturnType<typeof userEvent.setup>, hop: HopId, kind: FaultKind) {
  await user.click(screen.getByRole('radio', { name: new RegExp(`^${hop}:`) }))
  await user.click(screen.getByRole('button', { name: 'Place it here' }))
  await user.click(screen.getByRole('radio', { name: INKWELL_PATH.kinds[kind] }))
  await user.click(screen.getByRole('button', { name: 'That is what failed' }))
}

describe('a placement check', () => {
  it('says what passing gives and does not give before it starts', () => {
    renderAt(WEEK_6)
    expect(screen.getByRole('heading', { level: 1, name: 'Week 6 placement check' })).toBeVisible()
    expect(screen.getByText(/3 of the week's request-path scenarios/)).toHaveTextContent(
      'You need all of them. You get one attempt at each, with no hints and no Show me.'
    )
    expect(screen.getByText('If you pass:').parentElement).toHaveTextContent(
      'Passing marks the week done; your portfolio entry for it stays empty.'
    )
    expect(screen.getByText("If you don't:").parentElement).toHaveTextContent('it costs nothing')
    expect(screen.getByRole('link', { name: 'Go to the lesson instead' })).toHaveAttribute(
      'href',
      '#/lesson/follow-the-packet?track=practitioner'
    )
  })

  it('places the week out when every scenario is right first time, and nothing else', async () => {
    const { store, user } = renderAt(WEEK_6)
    await user.click(screen.getByRole('button', { name: 'Start the placement check' }))

    for (const [index, [title, hop, kind]] of ANSWERS.entries()) {
      expect(
        screen.getByRole('heading', { level: 2, name: `Scenario ${index + 1} of 3` })
      ).toBeVisible()
      expect(
        screen.getByRole('heading', { level: 3, name: `${index + 1}. ${title}` })
      ).toBeVisible()
      expect(screen.getByText(/passed so far/)).toHaveTextContent(`${index} passed so far.`)
      expect(screen.queryByRole('button', { name: 'Get a hint' })).not.toBeInTheDocument()
      expect(lessonStatus(store.get(), 'follow-the-packet')).toBe('not-started')
      await answer(user, hop, kind)
    }

    expect(screen.getByRole('status')).toHaveTextContent(
      'Passed. Week 6 is placed out: it counts as done, and your portfolio entry for it stays empty.'
    )
    expect(lessonStatus(store.get(), 'follow-the-packet')).toBe('placed-out')
    const saved = store.get().lessons['follow-the-packet']
    expect(Object.keys(saved).sort()).toEqual(['checked', 'placedOutAt'])

    await user.click(screen.getByRole('link', { name: 'View your portfolio' }))
    const entry = screen.getByRole('heading', {
      level: 2,
      name: 'A request-path diagram',
    }).parentElement!
    expect(entry).toHaveTextContent('Status: Placed out')
    expect(entry).toHaveTextContent(PLACED_OUT_REASON)
    expect(entry).not.toHaveTextContent(/complete/i)
  })

  it('sends the learner to the lesson on one wrong answer, and saves nothing about it', async () => {
    const { store, user } = renderAt(WEEK_6)
    await user.click(screen.getByRole('button', { name: 'Start the placement check' }))
    await user.click(screen.getByRole('radio', { name: /^web:/ }))
    await user.click(screen.getByRole('button', { name: 'Place it here' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Follow the packet' })
    ).toBeVisible()
    expect(screen.getByText(/The placement check didn't pass this time/)).toHaveTextContent(
      'that costs nothing'
    )
    expect(store.get().lessons['follow-the-packet']).not.toHaveProperty('placedOutAt')
    expect(lessonStatus(store.get(), 'follow-the-packet')).toBe('in-progress')
    expect(
      screen.getByRole('link', { name: 'Take the week 6 placement check' })
    ).toBeInTheDocument()
  })

  it('fails on a wrong kind in a later scenario too', async () => {
    const { store, user } = renderAt(WEEK_6)
    await user.click(screen.getByRole('button', { name: 'Start the placement check' }))
    await answer(user, 'lb', 'healthCheckWrong')
    await answer(user, 'edge', 'regionDown')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Follow the packet' })
    ).toBeVisible()
    expect(lessonStatus(store.get(), 'follow-the-packet')).not.toBe('placed-out')
  })

  it('plays week 5 in a terminal, one mission at a time, and fails an unfinished one', async () => {
    const { store, user } = renderAt('#/placement/week-05?track=practitioner')
    expect(screen.getByText(/2 of the week's terminal missions/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Start the placement check' }))
    expect(screen.getByRole('heading', { level: 2, name: 'Mission 1 of 2' })).toBeVisible()
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Find the real config' })
    ).toBeVisible()
    const check = screen.getByRole('button', { name: 'Check my work' })
    await waitFor(() => expect(check).toBeEnabled())
    await user.click(check)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Files and logs, on call' })
    ).toBeVisible()
    expect(screen.getByText(/The placement check didn't pass this time/)).toBeVisible()
    expect(lessonStatus(store.get(), 'linux-files-and-logs')).toBe('in-progress')
  })

  it('is not found for a week without one, or a week that does not exist', () => {
    renderAt('#/placement/week-07')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Page not found')
    expect(screen.queryByRole('button', { name: 'Start the placement check' })).toBeNull()
  })
})

describe('placed out, wherever status is shown', () => {
  const week5 = findUnit(COURSE, 'week-05')!
  const week = (label: string) => screen.getByText(label).closest('li')!

  it('offers the check on the course map for weeks 5 and 6 only', () => {
    renderAt('#/course/practitioner')
    expect(
      within(week('Week 5')).getByRole('link', { name: 'Take the week 5 placement check' })
    ).toHaveAttribute('href', '#/placement/week-05?track=practitioner')
    expect(week('Week 5')).toHaveTextContent(
      'Passing marks the week done; your portfolio entry for it stays empty.'
    )
    expect(
      within(week('Week 6')).getByRole('link', { name: 'Take the week 6 placement check' })
    ).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /placement check/ })).toHaveLength(2)
  })

  it('shows the week as placed out on the course map, never as complete', () => {
    const { store } = renderAt('#/course/practitioner')
    store.update((p) => placeOut(p, ['linux-files-and-logs'], NOW))
    return waitFor(() => {
      expect(week('Week 5')).toHaveTextContent('Placed out. This week counts as done')
      const lesson = within(week('Week 5')).getByRole('link', { name: 'Files and logs, on call' })
      expect(lesson.parentElement).toHaveTextContent('Placed out')
      expect(lesson.parentElement).not.toHaveTextContent('Complete')
      expect(
        within(week('Week 5')).queryByRole('link', { name: /placement check/ })
      ).not.toBeInTheDocument()
      expect(groupStatus(store.get(), week5.lessons)).toBe('placed-out')
    })
  })

  it('counts it apart from complete on the progress page', async () => {
    const { store } = renderAt('#/progress')
    store.update((p) => placeOut(p, ['linux-files-and-logs'], NOW))
    await waitFor(() =>
      expect(screen.getByText(/Practitioner:/).parentElement).toHaveTextContent(
        '0 of 13 lessons complete, 1 placed out by a placement check so far.'
      )
    )
    expect(screen.getByText(/Reliability for Everyone:/).parentElement).toHaveTextContent(
      '0 of 13 lessons complete so far.'
    )
  })

  it('says so on the lesson, which still plays, and complete replaces it', async () => {
    const { store, user } = renderAt('#/lesson/follow-the-packet?track=practitioner')
    store.update((p) => placeOut(p, ['follow-the-packet'], NOW))
    expect(await screen.findByText('Placed out.')).toBeVisible()
    expect(screen.getByText('Placed out.').parentElement).toHaveTextContent(
      'your portfolio entry for it stays empty'
    )
    expect(screen.queryByRole('link', { name: /placement check/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: '1. Something went wrong' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Mark lesson complete' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Mark lesson complete' }))
    expect(lessonStatus(store.get(), 'follow-the-packet')).toBe('complete')
    expect(screen.queryByText('Placed out.')).not.toBeInTheDocument()
  })

  it('does not offer the check on a lesson already complete', () => {
    const { store } = renderAt('#/lesson/follow-the-packet?track=practitioner')
    store.update((p) => setComplete(p, 'follow-the-packet', true, NOW))
    return waitFor(() =>
      expect(screen.queryByRole('link', { name: /placement check/ })).not.toBeInTheDocument()
    )
  })

  it('lists a placed-out week with no artifact in the portfolio, as empty', async () => {
    const { store } = renderAt('#/portfolio')
    expect(screen.queryByRole('heading', { name: 'Files and logs, on call' })).toBeNull()
    store.update((p) => placeOut(p, ['linux-files-and-logs'], NOW))
    const heading = await screen.findByRole('heading', { name: 'Files and logs, on call' })
    expect(heading.parentElement).toHaveTextContent(PLACED_OUT_REASON)
  })
})
