import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Lesson } from '../course'
import { INKWELL_BOXES } from '../course/lessons/phase1'
import { lessonStatus, PROGRESS_KEY } from '../progress/progress'
import { createProgressStore, type StorageLike } from '../progress/store'
import { createMemoryApiClient, type ApiConnection } from '../api'
import { App } from './App'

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

function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function renderAt(hash: string, storage: StorageLike = memoryStorage()) {
  window.location.hash = hash
  const store = createProgressStore(storage)
  const view = render(<App store={store} />)
  return { store, storage, ...view }
}

/** Temporarily gives a Phase 1 lesson a checklist, as #19 will. */
function withChecklist(lesson: Lesson, run: () => Promise<void>) {
  const original = lesson.check
  lesson.check = [
    { id: 'explain-self-heal', text: 'Explain why an unplugged copy comes back' },
    {
      id: 'desired-vs-actual',
      text: 'Say the difference between what you asked for and what runs',
    },
  ]
  return run().finally(() => {
    lesson.check = original
  })
}

describe('the account entry in the header', () => {
  const SIGN_IN_URL = 'https://api.example.test/auth/github'

  function renderWith(connection: ApiConnection | undefined, hash = '#/') {
    window.location.hash = hash
    const storage = memoryStorage()
    render(<App store={createProgressStore(storage)} connection={connection} />)
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows no sign-in and logs nothing when no API is configured', async () => {
    const consoleError = vi.spyOn(console, 'error')
    renderWith(undefined, '#/account')

    expect(await screen.findByText(/This copy of the academy has no accounts/)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Site' })
    expect(within(nav).queryByRole('link', { name: 'Sign in with GitHub' })).not.toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: /^@/ })).not.toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Practitioner' })).toBeInTheDocument()
    expect(consoleError).not.toHaveBeenCalled()
  })

  it('offers sign-in with GitHub to an anonymous visitor when an API is active', async () => {
    const client = createMemoryApiClient()
    await client.logout()
    renderWith({ client, signInUrl: SIGN_IN_URL })

    const nav = screen.getByRole('navigation', { name: 'Site' })
    expect(await within(nav).findByRole('link', { name: 'Sign in with GitHub' })).toHaveAttribute(
      'href',
      SIGN_IN_URL
    )
    expect(screen.getByRole('link', { name: 'Start week 1' })).toBeInTheDocument()
  })

  it('shows the signed-in handle, linking to the account page', async () => {
    const user = userEvent.setup()
    renderWith({ client: createMemoryApiClient(), signInUrl: SIGN_IN_URL })

    const nav = screen.getByRole('navigation', { name: 'Site' })
    const handle = await within(nav).findByRole('link', { name: '@local-learner' })
    expect(handle).toHaveAttribute('href', '#/account')
    expect(within(nav).queryByRole('link', { name: 'Sign in with GitHub' })).not.toBeInTheDocument()

    await user.click(handle)
    expect(await screen.findByRole('heading', { name: 'GitHub identity' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(
      await within(nav).findByRole('link', { name: 'Sign in with GitHub' })
    ).toBeInTheDocument()
  })

  it('links to the account page when the session could not be loaded', async () => {
    const memory = createMemoryApiClient()
    renderWith({
      client: {
        ...memory,
        getSession: async () => ({ kind: 'err', error: { code: 'network', message: 'offline' } }),
      },
      signInUrl: SIGN_IN_URL,
    })

    const nav = screen.getByRole('navigation', { name: 'Site' })
    expect(await within(nav).findByRole('link', { name: 'Account' })).toHaveAttribute(
      'href',
      '#/account'
    )
  })

  it('talks to the API named by VITE_API_BASE_URL, with the session cookie', async () => {
    const calls: string[] = []
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/')
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${url} ${init?.credentials}`)
      return new Response('{"code":"unauthorized","message":"Sign in required"}', { status: 401 })
    })
    renderWith(undefined)

    const nav = screen.getByRole('navigation', { name: 'Site' })
    expect(await within(nav).findByRole('link', { name: 'Sign in with GitHub' })).toHaveAttribute(
      'href',
      SIGN_IN_URL
    )
    expect(calls).toEqual(['GET https://api.example.test/session include'])
  })

  it('runs without an API, and says why, when VITE_API_BASE_URL is not usable', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('VITE_API_BASE_URL', 'http://api.example.test')
    renderWith(undefined, '#/account')

    expect(await screen.findByText(/This copy of the academy has no accounts/)).toBeInTheDocument()
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError.mock.calls[0]?.join(' ')).toContain('must use https, or http on localhost')
  })
})

describe('the landing page', () => {
  it('states free-to-start details first, links to Acts, and starts either preserved track', () => {
    renderAt('#/')
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings[0]).toBe('Free to start')
    expect(screen.getByText(/browser experience is free to start/i)).toBeInTheDocument()
    expect(screen.queryByText(/academy never takes/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Explore Acts and Modules' })).toHaveAttribute(
      'href',
      '#/acts'
    )
    expect(screen.getByRole('link', { name: 'Start week 1' })).toHaveAttribute(
      'href',
      '#/lesson/inkwell-boxes?track=practitioner'
    )
    expect(screen.getByRole('link', { name: 'Start module 1' })).toHaveAttribute(
      'href',
      '#/lesson/inkwell-boxes?track=everyone'
    )
  })
})

describe('the AI policy', () => {
  it('opens the Practitioner track and returns at Phase 4 and Phase 6', () => {
    renderAt('#/course/practitioner')
    const policy = screen.getByRole('complementary', {
      name: 'Bring your own AI for learning; off during outages',
    })
    expect(policy).toBeInTheDocument()
    expect(within(policy).getByText(/Bring your own AI assistant/)).toBeInTheDocument()
    expect(within(policy).queryByText(/weeks 1–26/)).not.toBeInTheDocument()
    expect(
      screen.getByRole('complementary', { name: 'A reminder before you take the pager' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('complementary', { name: 'Building and supervising an AI SRE agent' })
    ).toBeInTheDocument()
  })

  it('has a gentler version for Reliability for Everyone', () => {
    renderAt('#/course/everyone')
    expect(
      screen.getByRole('complementary', { name: 'A note on AI assistants' })
    ).toBeInTheDocument()
  })
})

describe('the course map', () => {
  it('shows every Practitioner week, with unwritten ones marked coming soon', () => {
    renderAt('#/course/practitioner')
    expect(screen.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeInTheDocument()
    for (let week = 1; week <= 28; week++) {
      expect(screen.getByText(`Week ${week}`)).toBeInTheDocument()
    }
    expect(screen.getAllByText('Coming soon').length).toBe(14)
    expect(screen.getByRole('link', { name: INKWELL_BOXES.title })).toBeInTheDocument()
  })

  it('lists the lessons of weeks 11, 12, 13, 16, 17, 24, 25 and 26 where they used to say coming soon', () => {
    renderAt('#/course/practitioner')
    const week11 = screen.getByText('Week 11').closest('li')!
    expect(within(week11).queryByText('Coming soon')).not.toBeInTheDocument()
    expect(within(week11).getByRole('link', { name: 'SLIs from user journeys' })).toBeVisible()
    expect(within(week11).getByRole('link', { name: 'From an SLI to a target' })).toBeVisible()

    const week12 = screen.getByText('Week 12').closest('li')!
    expect(within(week12).queryByText('Coming soon')).not.toBeInTheDocument()
    expect(within(week12).getByRole('link', { name: 'The error budget policy' })).toBeVisible()

    const week13 = screen.getByText('Week 13').closest('li')!
    expect(within(week13).queryByText('Coming soon')).not.toBeInTheDocument()
    expect(within(week13).getByRole('link', { name: 'Burn-rate alerting' })).toBeVisible()

    const week16 = screen.getByText('Week 16').closest('li')!
    expect(within(week16).queryByText('Coming soon')).not.toBeInTheDocument()
    expect(
      within(week16).getByRole('link', { name: 'Incident command and status updates' })
    ).toBeVisible()

    const week17 = screen.getByText('Week 17').closest('li')!
    expect(within(week17).queryByText('Coming soon')).not.toBeInTheDocument()
    expect(
      within(week17).getByRole('link', {
        name: 'Postmortems: contributing factors and action items that get done',
      })
    ).toBeVisible()

    const week24 = screen.getByText('Week 24').closest('li')!
    expect(within(week24).queryByText('Coming soon')).not.toBeInTheDocument()
    expect(
      within(week24).getByRole('link', { name: 'Replication, quorums, and failure domains' })
    ).toBeVisible()

    const week25 = screen.getByText('Week 25').closest('li')!
    expect(within(week25).queryByText('Coming soon')).not.toBeInTheDocument()
    expect(
      within(week25).getByRole('link', { name: 'Non-abstract large system design' })
    ).toBeVisible()

    const week26 = screen.getByText('Week 26').closest('li')!
    expect(within(week26).queryByText('Coming soon')).not.toBeInTheDocument()
    expect(
      within(week26).getByRole('link', {
        name: 'Production readiness, security, and SRE engagement',
      })
    ).toBeVisible()
  })

  it('shows Phase 2 reading links on weeks 5–8', () => {
    renderAt('#/course/practitioner')
    const expected = [
      [
        'LinkedIn School of SRE: Linux Basics',
        'https://linkedin.github.io/school-of-sre/level101/linux_basics/intro/',
      ],
      [
        'LinkedIn School of SRE: Git',
        'https://linkedin.github.io/school-of-sre/level101/git/git-basics/',
      ],
      [
        'LinkedIn School of SRE: Linux Networking',
        'https://linkedin.github.io/school-of-sre/level101/linux_networking/intro/',
      ],
      [
        'LinkedIn School of SRE: Containers and Orchestration',
        'https://linkedin.github.io/school-of-sre/level102/containerization_and_orchestration/intro/',
      ],
      [
        'Site Reliability Engineering, chapter 2: The Production Environment at Google, from the Viewpoint of an SRE',
        'https://sre.google/sre-book/production-environment/',
      ],
    ] as const
    for (const [name, href] of expected) {
      const link = screen.getByRole('link', { name })
      expect(link).toHaveAttribute('href', href)
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noreferrer')
    }
  })

  it('switches to Reliability for Everyone, which shares the first week', async () => {
    renderAt('#/course/practitioner')
    const tracks = screen.getByRole('navigation', { name: 'Tracks' })
    await userEvent.click(within(tracks).getByRole('link', { name: 'Reliability for Everyone' }))
    expect(
      screen.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
    ).toBeInTheDocument()
    for (let module = 1; module <= 9; module++) {
      expect(screen.getByText(`Module ${module}`)).toBeInTheDocument()
    }
    expect(screen.getByText('Capstone')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: INKWELL_BOXES.title })).toHaveAttribute(
      'href',
      '#/lesson/inkwell-boxes?track=everyone'
    )
    expect(screen.getByRole('link', { name: 'How reliable is reliable enough?' })).toHaveAttribute(
      'href',
      '#/lesson/how-reliable-is-enough?track=everyone'
    )
    expect(
      screen.getByRole('link', { name: "Reliability from the customer's seat" })
    ).toHaveAttribute('href', '#/lesson/customer-journeys-to-slis?track=everyone')
    expect(screen.getByRole('link', { name: 'The error budget' })).toHaveAttribute(
      'href',
      '#/lesson/spending-the-error-budget?track=everyone'
    )
    expect(screen.getByRole('link', { name: 'Launch or fix?' })).toHaveAttribute(
      'href',
      '#/lesson/launch-or-fix?track=everyone'
    )
    expect(
      screen.getByRole('link', {
        name: 'In the incident room: severity, roles, and status updates',
      })
    ).toHaveAttribute('href', '#/lesson/in-the-incident-room?track=everyone')
    expect(
      screen.getByRole('link', { name: 'Afterwards: blameless postmortems and follow-through' })
    ).toHaveAttribute('href', '#/lesson/blameless-postmortems?track=everyone')
    expect(
      screen.getByRole('link', {
        name: 'Working with SRE: engagement models, on-call health, and toil',
      })
    ).toHaveAttribute('href', '#/lesson/working-with-sre?track=everyone')
    expect(
      screen.getByRole('link', {
        name: 'AI in the incident room: verifying summaries and setting agent boundaries',
      })
    ).toHaveAttribute('href', '#/lesson/ai-in-the-incident-room?track=everyone')
    expect(screen.getAllByText('Coming soon').length).toBe(1)
  })

  it('redirects an unknown track to the Practitioner map', () => {
    renderAt('#/course/nope')
    expect(screen.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeInTheDocument()
  })
})

describe('a lesson', () => {
  it('renders Watch, Do and Check, and launches the game for its chapters', () => {
    renderAt('#/lesson/inkwell-boxes?track=practitioner')
    expect(screen.getByRole('heading', { level: 1, name: INKWELL_BOXES.title })).toBeInTheDocument()
    for (const part of ['Watch', 'Do', 'Check']) {
      expect(screen.getByRole('heading', { level: 2, name: part })).toBeInTheDocument()
    }
    expect(screen.queryByRole('heading', { level: 2, name: 'Keep' })).not.toBeInTheDocument()
    // No video yet, so the written brief stands in.
    expect(document.querySelector('video')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'The one thing' })).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: "AWS's summary of the April 2011 event" })
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'Play this lesson' })).toHaveAttribute(
      'href',
      '/play.html?lesson=inkwell-boxes&track=practitioner'
    )
  })

  it('shows Keep when the lesson has an artifact', () => {
    renderAt('#/lesson/inkwell-first-page')
    expect(screen.getByRole('heading', { level: 2, name: 'Keep' })).toBeInTheDocument()
    expect(screen.getByText('Incident scorecard')).toBeInTheDocument()
  })

  it('keeps ticked checklist items after a reload', () =>
    withChecklist(INKWELL_BOXES, async () => {
      const { storage, unmount } = renderAt('#/lesson/inkwell-boxes')
      await userEvent.click(
        screen.getByRole('checkbox', { name: 'Explain why an unplugged copy comes back' })
      )
      unmount()

      renderAt('#/lesson/inkwell-boxes', storage)
      expect(
        screen.getByRole('checkbox', { name: 'Explain why an unplugged copy comes back' })
      ).toBeChecked()
      expect(screen.getByRole('checkbox', { name: /Say the difference/ })).not.toBeChecked()
      expect(storage.getItem(PROGRESS_KEY)).toContain('explain-self-heal')
    }))

  it('marks complete, and the course map shows it without a reload', async () => {
    const { store } = renderAt('#/lesson/inkwell-boxes?track=practitioner')
    await userEvent.click(screen.getByRole('button', { name: 'Mark lesson complete' }))
    expect(lessonStatus(store.get(), 'inkwell-boxes')).toBe('complete')

    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' })
    await userEvent.click(within(breadcrumb).getByRole('link', { name: 'Practitioner' }))
    const link = screen.getByRole('link', { name: INKWELL_BOXES.title })
    expect(link.parentElement).toHaveTextContent('Complete')
  })

  it('links to the next lesson in the same track, and offers Continue afterwards', async () => {
    renderAt('#/lesson/inkwell-boxes?track=practitioner')
    await userEvent.click(screen.getByRole('link', { name: /How a change reaches production/ }))
    expect(
      screen.getByRole('heading', { level: 1, name: 'How a change reaches production' })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute(
      'href',
      '#/lesson/inkwell-change?track=practitioner'
    )
  })

  it('says so for a lesson that does not exist', () => {
    renderAt('#/lesson/nope')
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
  })
})

describe('the nines game lesson (#18)', () => {
  it('plays on the lesson page and records the chosen SLO as the Keep', async () => {
    const user = userEvent.setup()
    const { store } = renderAt('#/lesson/inkwell-nines?track=practitioner')
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    const keep = () => screen.getByRole('heading', { level: 2, name: 'Keep' }).parentElement!
    expect(keep()).toHaveTextContent('Until you choose, nothing is saved here.')

    for (let month = 0; month < 6; month++) {
      await user.click(screen.getByRole('button', { name: 'Ship the next feature' }))
    }
    expect(screen.getByRole('heading', { name: 'Morgan’s review' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: '100%' }))
    expect(screen.getByRole('status')).toHaveTextContent('100% has none')
    expect(store.get().lessons['inkwell-nines']?.keep).toBeUndefined()

    await user.click(screen.getByRole('button', { name: '99.9%' }))
    expect(store.get().lessons['inkwell-nines']?.keep).toMatchObject({
      kind: 'slo',
      target: 0.999,
      windowDays: 30,
    })
    expect(keep()).toHaveTextContent(
      '99.9% of checkouts that succeed within 2 seconds, over 30 days'
    )
  })
})

describe('the week 5 terminal lesson (#24)', () => {
  it('plays its missions on the lesson page, starting with the first', async () => {
    renderAt('#/lesson/linux-files-and-logs?track=practitioner')
    expect(screen.getByRole('heading', { level: 1, name: 'Files and logs, on call' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    const missions = await screen.findByRole('navigation', { name: 'Missions' })
    expect(
      within(missions)
        .getAllByRole('button')
        .map((b) => b.textContent)
    ).toEqual([
      '1. Find the real config',
      '2. What went wrong at 14:00',
      '3. Follow one checkout',
      '4. Fix the one bad line',
    ])
    expect(screen.getByRole('heading', { level: 3, name: 'Find the real config' })).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'LinkedIn School of SRE: Linux Basics' })
    ).toHaveAttribute(
      'href',
      'https://linkedin.github.io/school-of-sre/level101/linux_basics/intro/'
    )
    expect(screen.getByRole('link', { name: 'LinkedIn School of SRE: Git' })).toHaveAttribute(
      'href',
      'https://linkedin.github.io/school-of-sre/level101/git/git-basics/'
    )
  })
})

describe('the week 6 path lesson (#29)', () => {
  it('teaches the three tools in its own text and plays the scenarios on the page', () => {
    renderAt('#/lesson/follow-the-packet?track=practitioner')
    expect(screen.getByRole('heading', { level: 1, name: 'Follow the packet' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    for (const tool of ['dig', 'curl -v', 'openssl s_client']) {
      expect(screen.getByRole('heading', { level: 4, name: new RegExp(`^${tool}:`) })).toBeVisible()
    }
    expect(
      within(screen.getByRole('navigation', { name: 'Scenarios' })).getAllByRole('button')
    ).toHaveLength(10)
    expect(screen.getByRole('heading', { level: 3, name: '1. Something went wrong' })).toBeVisible()
  })

  it('scores the request-path diagram against the rubric, without saving a new shape', async () => {
    const user = userEvent.setup()
    const { store, storage } = renderAt('#/lesson/follow-the-packet?track=practitioner')
    const keep = within(screen.getByRole('heading', { level: 2, name: 'Keep' }).parentElement!)
    expect(keep.getByRole('heading', { level: 3, name: 'A request-path diagram' })).toBeVisible()
    const checks = keep.getAllByRole('checkbox')
    expect(checks).toHaveLength(9)
    expect(keep.getByRole('status')).toHaveTextContent('0 of 9 are yes.')
    expect(checks[2]).toHaveAccessibleDescription(/ending at the edge/)

    await user.click(keep.getByRole('checkbox', { name: 'Does it show where TLS ends?' }))
    expect(keep.getByRole('status')).toHaveTextContent('1 of 9 are yes.Still to add:')
    expect(keep.getByRole('status')).toHaveTextContent('Does it show the health check?')
    await user.click(keep.getByRole('checkbox', { name: 'Does it show where TLS ends?' }))
    expect(keep.getByRole('status')).toHaveTextContent('0 of 9 are yes.')

    for (const check of checks) await user.click(check)
    await user.type(keep.getByLabelText(/Where your work is/), 'my notebook, page 12')
    expect(keep.getByRole('status')).toHaveTextContent(
      'All 9 are yes: your work is finished (my notebook, page 12).'
    )
    expect(store.get().lessons['follow-the-packet']?.keep).toBeUndefined()
    expect(Object.keys(JSON.parse(storage.getItem(PROGRESS_KEY) ?? '{}').lessons ?? {})).toEqual([
      'follow-the-packet',
    ])
    expect(storage.getItem('sra:path-runs:v1')).toBeNull()
  })
})

describe('week 11 (#9)', () => {
  it('plays the SLI specification exercise on the page and scores the Keep against its rubric', async () => {
    const user = userEvent.setup()
    const { store } = renderAt('#/lesson/slis-from-user-journeys?track=practitioner')
    expect(screen.getByRole('heading', { level: 1, name: 'SLIs from user journeys' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'More details about the October 4 outage' })
    ).toBeVisible()
    expect(
      screen.getByRole('heading', { level: 3, name: 'The SLI specification form' })
    ).toBeVisible()
    expect(screen.getByRole('region', { name: 'A reader opens a published page' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Check my specifications' })).toBeDisabled()

    const keep = within(screen.getByRole('heading', { level: 2, name: 'Keep' }).parentElement!)
    expect(keep.getByRole('heading', { level: 3, name: 'SLI specifications' })).toBeVisible()
    const checks = keep.getAllByRole('checkbox')
    expect(checks).toHaveLength(7)
    for (const check of checks) await user.click(check)
    expect(keep.getByRole('status')).toHaveTextContent('All 7 are yes: your work is finished.')
    expect(store.get().lessons['slis-from-user-journeys']?.keep).toBeUndefined()
  })

  it('carries the page-availability SLI into the SLO workbench in the second lesson', () => {
    renderAt('#/lesson/sli-to-slo-target?track=practitioner')
    expect(screen.getByRole('heading', { level: 1, name: 'From an SLI to a target' })).toBeVisible()
    expect(
      screen.getByRole('heading', { level: 2, name: 'What target does last month support?' })
    ).toBeVisible()
    expect(screen.getByRole('link', { name: /Roblox Return to Service/ })).toBeVisible()
    expect(screen.getByRole('link', { name: /SLIs from user journeys/ })).toHaveAttribute(
      'rel',
      'prev'
    )
    expect(screen.queryByRole('heading', { level: 2, name: 'Keep' })).not.toBeInTheDocument()
  })
})

describe('week 13 (#9)', () => {
  it('plays the burn-rate alerting progression on the page and scores the Keep against its rubric', async () => {
    const user = userEvent.setup()
    const { store } = renderAt('#/lesson/alerting-on-slos?track=practitioner')
    expect(screen.getByRole('heading', { level: 1, name: 'Burn-rate alerting' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Knight Capital Americas LLC/ })).toBeVisible()
    expect(screen.getByRole('navigation', { name: 'Progression steps' })).toBeVisible()
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: /Step 1: Why a raw error-rate threshold fails/,
      })
    ).toBeVisible()

    const keep = within(screen.getByRole('heading', { level: 2, name: 'Keep' }).parentElement!)
    expect(
      keep.getByRole('heading', { level: 3, name: 'Alert rules (browser half)' })
    ).toBeVisible()
    const checks = keep.getAllByRole('checkbox')
    expect(checks).toHaveLength(7)
    for (const check of checks) await user.click(check)
    expect(keep.getByRole('status')).toHaveTextContent('All 7 are yes: your work is finished.')
    expect(store.get().lessons['alerting-on-slos']?.keep).toBeUndefined()
  })
})

describe('week 24 (#13)', () => {
  it('plays the failure-models scenario set on the lesson page with no Keep section', async () => {
    const user = userEvent.setup()
    renderAt('#/lesson/distributed-systems-failure-models?track=practitioner')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Replication, quorums, and failure domains' })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Keep' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /GitHub's October 21 post-incident analysis/ })
    ).toBeVisible()
    const nav = screen.getByRole('navigation', { name: 'Failure model scenarios' })
    expect(within(nav).getAllByRole('button')).toHaveLength(6)

    await user.click(
      screen.getByRole('radio', {
        name: 'Majority side elects a new leader and keeps serving; minority side refuses writes',
      })
    )
    await user.click(screen.getByRole('button', { name: 'Run simulation and compare' }))
    expect(screen.getByText('Prediction matched')).toBeVisible()
  })
})

describe('week 25 (#13)', () => {
  it('plays the 7-step Image Server capacity workshop and scores the design document rubric without saving a new shape', async () => {
    const user = userEvent.setup()
    const { store } = renderAt('#/lesson/non-abstract-system-design?track=practitioner')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Non-abstract large system design' })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', {
        name: 'Bringing Pokémon GO to life on Google Cloud',
      })
    ).toBeVisible()
    const nav = screen.getByRole('navigation', { name: 'Workshop steps' })
    expect(within(nav).getAllByRole('button')).toHaveLength(7)

    await user.click(screen.getByRole('radio', { name: /99\.9% availability/ }))
    await user.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText('Sound design')).toBeVisible()

    const keep = within(screen.getByRole('heading', { level: 2, name: 'Keep' }).parentElement!)
    expect(keep.getByRole('heading', { level: 3, name: 'A design document' })).toBeVisible()
    const checks = keep.getAllByRole('checkbox')
    expect(checks).toHaveLength(7)
    for (const check of checks) await user.click(check)
    expect(keep.getByRole('status')).toHaveTextContent('All 7 are yes: your work is finished.')
    expect(store.get().lessons['non-abstract-system-design']?.keep).toBeUndefined()
  })
})

describe('week 26 (#13)', () => {
  it('plays the SRE engagement and PRR exercise and scores the readiness review rubric without saving a new shape', async () => {
    const user = userEvent.setup()
    const { store } = renderAt('#/lesson/production-readiness-and-engagement?track=practitioner')
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Production readiness, security, and SRE engagement',
      })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    const watch = within(screen.getByRole('region', { name: 'Watch' }))
    expect(
      watch.getByRole('link', {
        name: 'Mozilla Hacks: Technical Details on the Recent Firefox Add-on Outage',
      })
    ).toBeVisible()
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'The wider job at Inkwell: SRE engagement and readiness review',
      })
    ).toBeVisible()

    const keep = within(screen.getByRole('heading', { level: 2, name: 'Keep' }).parentElement!)
    expect(keep.getByRole('heading', { level: 3, name: 'A readiness review' })).toBeVisible()
    const checks = keep.getAllByRole('checkbox')
    expect(checks).toHaveLength(7)
    for (const check of checks) await user.click(check)
    expect(keep.getByRole('status')).toHaveTextContent('All 7 are yes: your work is finished.')
    expect(store.get().lessons['production-readiness-and-engagement']?.keep).toBeUndefined()
  })
})

describe('the progress page', () => {
  it('summarizes progress per track', async () => {
    const { store } = renderAt('#/progress')
    expect(screen.getByText(/Practitioner:/).parentElement).toHaveTextContent('0 of 16 lessons')
    store.update((p) => ({
      ...p,
      lessons: { 'inkwell-boxes': { checked: [], completedAt: '2026-11-21T00:00:00Z' } },
    }))
    expect(await screen.findByText(/Practitioner:/)).toBeInTheDocument()
    expect(screen.getByText(/Practitioner:/).parentElement).toHaveTextContent('1 of 16 lessons')
    expect(screen.getByText(/Reliability for Everyone:/).parentElement).toHaveTextContent(
      '1 of 13 lessons'
    )
  })

  it('confirms before clearing progress in a dialog', async () => {
    const user = userEvent.setup()
    const { store } = renderAt('#/progress')
    store.update((p) => ({
      ...p,
      lessons: { 'inkwell-boxes': { checked: [], completedAt: '2026-11-21T00:00:00Z' } },
    }))

    await user.click(screen.getByRole('button', { name: 'Clear progress' }))
    const dialog = screen.getByRole('dialog', { name: 'Clear all progress?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(lessonStatus(store.get(), 'inkwell-boxes')).toBe('complete')

    await user.click(screen.getByRole('button', { name: 'Clear progress' }))
    const confirmDialog = screen.getByRole('dialog', { name: 'Clear all progress?' })
    await user.click(within(confirmDialog).getByRole('button', { name: 'Clear progress' }))
    expect(screen.getByRole('status')).toHaveTextContent('Progress cleared.')
    expect(lessonStatus(store.get(), 'inkwell-boxes')).toBe('not-started')
  })
})

describe('the academy shell', () => {
  it('moves focus to main when the skip link is activated', async () => {
    const user = userEvent.setup()
    renderAt('#/')
    await user.click(screen.getByRole('link', { name: 'Skip to content' }))
    expect(screen.getByRole('main')).toHaveFocus()
  })
})

describe('Reliability for Everyone module 3 (#6)', () => {
  it('plays the user journeys to SLIs exercise on the lesson page', async () => {
    const user = userEvent.setup()
    renderAt('#/lesson/customer-journeys-to-slis?track=everyone')
    expect(
      screen.getByRole('heading', { level: 1, name: "Reliability from the customer's seat" })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: '1. Sort the user journeys by customer importance',
      })
    ).toBeVisible()
    await user.selectOptions(screen.getByLabelText('Rank for Write and save a document'), '1')
    await user.click(screen.getByRole('radio', { name: /Share of save requests that succeed/ }))
    await user.click(screen.getByRole('radio', { name: /Share of checkout attempts that finish/ }))
    await user.click(screen.getByRole('radio', { name: /Share of search queries that return/ }))
    await user.click(screen.getByRole('radio', { name: /Share of requested backups that deliver/ }))
    await user.click(screen.getByRole('button', { name: 'Check my choices' }))
    expect(screen.getByText('Goal met')).toBeVisible()
  })
})

describe('Reliability for Everyone module 4 (#6)', () => {
  it('plays the SLO workbench quarter scenario on the lesson page', async () => {
    const user = userEvent.setup()
    renderAt('#/lesson/spending-the-error-budget?track=everyone')
    expect(screen.getByRole('heading', { level: 1, name: 'The error budget' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Spending the quarterly error budget' })
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Replay full quarter' }))
    expect(screen.getByText(/Budget breached · Ran out on day 64/)).toBeVisible()
    expect(screen.getByText('Pause feature launches')).toBeVisible()
  })
})

describe('Reliability for Everyone module 6 (#6)', () => {
  it('plays the INC-204 wheel incident across both non-engineering roles on the lesson page', async () => {
    const user = userEvent.setup()
    renderAt('#/lesson/in-the-incident-room?track=everyone')
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'In the incident room: severity, roles, and status updates',
      })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: 'The May 12 Notebooks export outage' })
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Start incident' }))
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: /Save errors flood Support while crash graphs stay green/,
      })
    ).toBeVisible()
  })
})

describe('Practitioner week 16 (#10)', () => {
  it('plays INC-204 from the commander’s seat on the lesson page, with the Keep scored below it', async () => {
    const user = userEvent.setup()
    renderAt('#/lesson/incident-command-and-comms?track=practitioner')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Incident command and status updates' })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'The May 12 Notebooks export outage: command and comms',
      })
    ).toBeVisible()
    expect(screen.getByRole('radio', { name: /Incident commander/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Communications lead/ })).not.toBeChecked()
    expect(screen.queryByRole('radio', { name: /Customer liaison/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Start incident' }))
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: /You take command, and nobody has called a severity/,
      })
    ).toBeVisible()

    const keep = screen.getByRole('region', { name: 'Keep' })
    expect(
      within(keep).getByRole('heading', {
        level: 3,
        name: 'Three status updates and a handoff note',
      })
    ).toBeVisible()
    expect(within(keep).getAllByRole('checkbox')).toHaveLength(9)
  })
})

describe('Practitioner week 17 (#10)', () => {
  it('shows the reading club, plays the INC-204 review and ends with a rubric-scored postmortem', async () => {
    const user = userEvent.setup()
    renderAt('#/lesson/postmortem-contributing-factors?track=practitioner')
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Postmortems: contributing factors and action items that get done',
      })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'The reading club' })).toBeVisible()
    expect(
      screen.getByRole('link', { name: /statements on the NOTAM system outage of January 11/ })
    ).toHaveAttribute('href', 'https://www.faa.gov/newsroom/faa-notam-statement')
    expect(screen.getByRole('article', { name: 'Postmortem INC-204' })).toBeVisible()
    expect(
      screen.queryByRole('region', { name: 'Rank action items against the Q3 roadmap' })
    ).not.toBeInTheDocument()

    const factors = screen.getByRole('region', {
      name: 'Separate contributing factors from a root cause',
    })
    await user.click(
      within(factors).getByRole('checkbox', {
        name: 'Root cause: the export worker limit was set to 40.',
      })
    )
    await user.click(within(factors).getByRole('button', { name: 'Check contributing factors' }))
    expect(within(factors).getByText('One cause standing in for all of them')).toBeVisible()

    const keep = screen.getByRole('region', { name: 'Keep' })
    expect(within(keep).getByRole('heading', { level: 3, name: 'A postmortem' })).toBeVisible()
    expect(within(keep).getByText(/Until the local lab ships/)).toBeVisible()
    expect(within(keep).getAllByRole('checkbox')).toHaveLength(8)
  })
})

describe('Reliability for Everyone module 7 (#6)', () => {
  it('plays the postmortem find-rewrite and roadmap exercise on the lesson page', async () => {
    const user = userEvent.setup()
    renderAt('#/lesson/blameless-postmortems?track=everyone')
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Afterwards: blameless postmortems and follow-through',
      })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Postmortem INC-204' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Play next quarter (Q3)' }))
    expect(screen.getByText(/Plan went wrong:/)).toBeVisible()
  })
})

describe('Reliability for Everyone module 8 (#6)', () => {
  it('plays the SRE engagement and on-call health exercise on the lesson page', async () => {
    const user = userEvent.setup()
    renderAt('#/lesson/working-with-sre?track=everyone')
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Working with SRE: engagement models, on-call health, and toil',
      })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('table')).toHaveLength(3)

    const billingGroup = screen.getByRole('group', { name: 'Billing & Checkout' })
    const webGroup = screen.getByRole('group', { name: 'Notebooks Web & Search' })
    const betaGroup = screen.getByRole('group', { name: 'Classroom Templates Beta' })
    await user.click(within(billingGroup).getByRole('radio', { name: /Embedded \(3 units\)/ }))
    await user.click(within(webGroup).getByRole('radio', { name: /Platform \(1 unit\)/ }))
    await user.click(within(betaGroup).getByRole('radio', { name: /Self-managed \(0 units\)/ }))
    await user.click(screen.getByRole('button', { name: 'Play next two quarters' }))
    expect(screen.getByText(/Part 1 met:/)).toBeVisible()
  })
})

describe('Reliability for Everyone module 9 (#6)', () => {
  it('plays the AI incident summary and agent authority exercise on the lesson page', async () => {
    const user = userEvent.setup()
    renderAt('#/lesson/ai-in-the-incident-room?track=everyone')
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'AI in the incident room: verifying summaries and setting agent boundaries',
      })
    ).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Play this lesson' })).not.toBeInTheDocument()
    expect(screen.getByRole('tablist', { name: 'Inkwell incident summaries' })).toBeVisible()

    const tablist = screen.getByRole('tablist', { name: 'Inkwell incident summaries' })
    await user.click(within(tablist).getByRole('tab', { name: /INC-314/ }))
    const inc314Summary = screen.getByRole('region', { name: 'AI-written summary for INC-314' })
    await user.click(within(inc314Summary).getByRole('radio', { name: /No mistake/ }))
    await user.click(
      within(inc314Summary).getByRole('radio', { name: /Every claim checks out in the record/ })
    )
    await user.click(within(inc314Summary).getByRole('button', { name: 'Check INC-314' }))
    expect(within(inc314Summary).getByText(/INC-314 verified:/)).toBeVisible()
  })
})
