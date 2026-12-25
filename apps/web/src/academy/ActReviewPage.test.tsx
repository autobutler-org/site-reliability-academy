import { loadOutline } from '@sra/content/outline'
import type { ApiError, ForkConnection, GradeRecord, Outcome } from '@sra/domain/contract'
import type { Act, Course } from '@sra/domain/course'
import { parseFavorId, type FavorOutcome, type FavorRecord } from '@sra/domain/favors'
import { parseAttemptId, parseStakeholderId } from '@sra/domain/ids'
import { err, isOk, ok, type Result } from '@sra/domain/result'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { ApiProvider, createMemoryApiClient, type ApiClient } from '../api'
import { axeViolations } from '../test/axe'
import { ActReviewPage } from './ActReviewPage'
import { ActsCourseMap } from './ActsCourseMap'
import { RouteLink } from './RouteLink'

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected ok test fixture')
  return result.value
}

function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Expected the outline to have this entry')
  return value
}

const COURSE: Course = must(loadOutline())
const ACT: Act = present(COURSE.acts[0])
const NEXT_ACT: Act = present(COURSE.acts[1])
const OUTAGE = present(ACT.modules[0]).outage
const SECOND_OUTAGE = present(ACT.modules[1]).outage

const T0 = Date.UTC(2026, 11, 20, 14, 0, 0)
const MINUTE = 60_000
const SHA_POSTMORTEM = 'abc1234'.padEnd(40, '0')
const SHA_PREVENTION = 'def5678'.padEnd(40, '0')
const SIGN_IN_URL = 'https://api.example.test/auth/github'
const OFFLINE: ApiError = { code: 'network', message: 'The network is down' }
const FORK: ForkConnection = {
  status: 'connected',
  repo: 'ada-lovelace/sre-academy-template',
  lastSyncedAt: T0,
}

const ARTIFACT_RECORDS: readonly GradeRecord[] = [
  {
    component: 'postmortem',
    exerciseId: OUTAGE.id,
    outcome: 'passed',
    commitSha: SHA_POSTMORTEM,
    gradedBy: 'api',
    gradedAt: T0 + 60 * MINUTE,
  },
  {
    component: 'prevention',
    exerciseId: OUTAGE.id,
    outcome: 'passed',
    commitSha: SHA_PREVENTION,
    gradedBy: 'api',
    gradedAt: T0 + 90 * MINUTE,
  },
  {
    component: 'postmortem',
    exerciseId: NEXT_ACT.final.id,
    outcome: 'passed',
    commitSha: 'fff9999'.padEnd(40, '0'),
    gradedBy: 'api',
    gradedAt: T0 + 95 * MINUTE,
  },
  {
    component: 'exercise',
    exerciseId: OUTAGE.id,
    outcome: 'passed',
    gradedBy: 'api',
    gradedAt: T0 + 96 * MINUTE,
  },
]

const favor = (number: number, outcome: FavorOutcome, ask: string): FavorRecord => ({
  id: must(parseFavorId(`favor-${number}`)),
  attemptId: must(parseAttemptId(`attempt-${number}`)),
  coworkerId: must(parseStakeholderId('alex-chen')),
  ask,
  outcome,
  recordedAt: T0 + number * MINUTE,
})

const FAVORS: readonly FavorRecord[] = [
  favor(3, 'declined_well', 'Skip the canary for an urgent copy change'),
  favor(1, 'helped', 'Review the readiness probe timeout'),
  favor(2, 'taught', 'Show me how to read the burn rate graph'),
  favor(4, 'declined_well', 'Restart the staging database for me'),
]

type Run = {
  readonly exercise: typeof OUTAGE
  readonly startsAt: number
  readonly lastsMs: number
  readonly outcome: Outcome
}

const TWO_ATTEMPTS: readonly Run[] = [
  { exercise: OUTAGE, startsAt: T0, lastsMs: 10 * MINUTE, outcome: 'failed' },
  { exercise: OUTAGE, startsAt: T0 + 30 * MINUTE, lastsMs: 4 * MINUTE, outcome: 'passed' },
]

async function playedClient(
  runs: readonly Run[],
  options: {
    readonly favors?: readonly FavorRecord[]
    readonly gradeRecords?: readonly GradeRecord[]
    readonly fork?: ForkConnection
  } = {}
): Promise<ApiClient> {
  const clock = { now: T0, outcome: 'passed' as Outcome }
  const client = createMemoryApiClient({
    ...options,
    now: () => clock.now,
    gradeAttempt: () => clock.outcome,
  })
  for (const run of runs) {
    clock.now = run.startsAt
    clock.outcome = run.outcome
    const attempt = must(await client.startAttempt(run.exercise.id))
    clock.now = run.startsAt + run.lastsMs
    must(await client.submitAttempt(attempt.id, { note: 'Done' }))
  }
  return client
}

function inProviders(client: ApiClient, path: string, routes: ReactElement) {
  return (
    <ApiProvider client={client} signInUrl={SIGN_IN_URL}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>{routes}</Routes>
      </MemoryRouter>
    </ApiProvider>
  )
}

function renderReview(client: ApiClient, actId: string = ACT.id) {
  render(
    inProviders(
      client,
      `/acts/${actId}/review`,
      <>
        <Route path="/acts/:actId/review" element={<ActReviewPage />} />
        <Route path="/acts" element={<p>The course map</p>} />
        <Route path="/portfolio" element={<p>The portfolio</p>} />
      </>
    )
  )
  return userEvent.setup()
}

const region = (name: string) => screen.findByRole('region', { name })

const metric = (term: string): HTMLElement => {
  const group = screen.getByText(term, { selector: 'dt' }).parentElement
  if (!group) throw new Error(`no metric ${term}`)
  return group
}

describe('the act review page', () => {
  it('renders the learner own act metrics, each as a text value', async () => {
    renderReview(await playedClient(TWO_ATTEMPTS))

    expect(screen.getByRole('status')).toHaveTextContent('Loading your act review')
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: `Act ${ACT.number} review: ${ACT.title}`,
      })
    ).toBeInTheDocument()
    await region('Your reliability numbers')

    expect(metric('Outages reviewed')).toHaveTextContent('2')
    expect(metric('Mean time to detect')).toHaveTextContent('7 min')
    expect(metric('Mean time to mitigate')).toHaveTextContent('7 min')
    expect(metric('Pages taken')).toHaveTextContent('0')
    expect(metric('Error budget spent')).toHaveTextContent('34.7%')
    expect(metric('Toil hours')).toHaveTextContent('0 hours')
    expect(await axeViolations()).toEqual([])
  })

  it('compares each outage attempt with the learner own previous attempt, in words', async () => {
    renderReview(
      await playedClient([
        ...TWO_ATTEMPTS,
        {
          exercise: SECOND_OUTAGE,
          startsAt: T0 + 60 * MINUTE,
          lastsMs: 4 * MINUTE,
          outcome: 'passed',
        },
        {
          exercise: present(ACT.modules[2]).outage,
          startsAt: T0 + 90 * MINUTE,
          lastsMs: 4 * MINUTE + 30_000,
          outcome: 'passed',
        },
      ])
    )

    const progression = within(await region('Your progression'))
    const rows = progression.getAllByRole('row')
    expect(rows).toHaveLength(5)

    expect(rows[1]).toHaveTextContent('1, Dec 20, 2026 (UTC)')
    expect(rows[1]).toHaveTextContent(OUTAGE.title)
    expect(rows[1]).toHaveTextContent('Did not pass')
    expect(rows[1]).toHaveTextContent('10 minYour first attempt')

    expect(rows[2]).toHaveTextContent('Passed')
    expect(rows[2]).toHaveTextContent('4 min6 min faster than your previous attempt')
    expect(rows[2]).toHaveTextContent('9.9%14.9% less than your previous attempt')

    expect(rows[3]).toHaveTextContent(SECOND_OUTAGE.title)
    expect(rows[3]).toHaveTextContent('4 minSame as your previous attempt')

    expect(rows[4]).toHaveTextContent('4 min 30 s30 s slower than your previous attempt')
    expect(rows[4]).toHaveTextContent('more than your previous attempt')
    expect(await axeViolations()).toEqual([])
  })

  it('lists the commit-backed artifacts of this act only, linked to the learner fork', async () => {
    const user = renderReview(
      await playedClient([], { gradeRecords: ARTIFACT_RECORDS, fork: FORK })
    )

    const artifacts = within(
      within(await region('Portfolio artifacts')).getByRole('list', {
        name: 'Commit-backed artifacts',
      })
    ).getAllByRole('listitem')
    expect(artifacts).toHaveLength(2)
    expect(artifacts[0]).toHaveTextContent('Postmortem')
    expect(artifacts[0]).toHaveTextContent(OUTAGE.title)
    expect(
      within(present(artifacts[0])).getByRole('link', { name: /Commit abc1234/ })
    ).toHaveAttribute(
      'href',
      `https://github.com/ada-lovelace/sre-academy-template/commit/${SHA_POSTMORTEM}`
    )
    expect(artifacts[1]).toHaveTextContent('Prevention build')
    expect(artifacts[1]).toHaveTextContent('def5678')
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('link', { name: 'Open your portfolio' }))
    expect(screen.getByText('The portfolio')).toBeInTheDocument()
  })

  it('shows the commit as text when no fork is connected', async () => {
    renderReview(await playedClient([], { gradeRecords: ARTIFACT_RECORDS }))

    const artifacts = within(await region('Portfolio artifacts'))
    expect(artifacts.getByText('abc1234')).toBeInTheDocument()
    expect(artifacts.queryByRole('link', { name: /Commit/ })).not.toBeInTheDocument()
  })

  it('says what will appear for a learner who has done nothing in the act yet', async () => {
    renderReview(createMemoryApiClient())

    expect(
      within(await region('Your reliability numbers')).getByText(/No graded outages in this act/)
    ).toBeInTheDocument()
    expect(
      within(await region('Your progression')).getByText(/Nothing to compare yet/)
    ).toBeInTheDocument()
    expect(
      within(await region('Portfolio artifacts')).getByText(/No commit-backed artifacts/)
    ).toBeInTheDocument()
    const favors = within(await region('Coworker favors'))
    expect(favors.getByText('No favors recorded yet.')).toBeInTheDocument()
    expect(favors.getAllByText('0 favors')).toHaveLength(4)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('frames all four favor outcomes in a private section apart from the graded numbers', async () => {
    renderReview(await playedClient(TWO_ATTEMPTS, { favors: FAVORS }))

    const section = await region('Coworker favors')
    const favors = within(section)
    expect(favors.getByText('Private')).toBeInTheDocument()
    expect(favors.getByText('Not graded')).toBeInTheDocument()
    expect(favors.getByRole('note')).toHaveTextContent(
      'They never affect your grades or what unlocks'
    )
    expect(favors.getByRole('note')).toHaveTextContent(
      'Only you see this record unless you choose to share it'
    )

    const outcome = (label: string) =>
      present(favors.getByText(label, { selector: 'dt' }).parentElement ?? undefined)
    expect(outcome('Taught')).toHaveTextContent('1 favor')
    expect(outcome('Helped')).toHaveTextContent('1 favor')
    expect(outcome('Declined well')).toHaveTextContent('2 favors')
    expect(outcome('Declined well')).toHaveTextContent(
      'That is a good outcome: protecting your focus is an SRE skill'
    )
    expect(outcome('Ignored')).toHaveTextContent('0 favors')
    expect(outcome('Ignored')).toHaveTextContent('Nothing is held against you')

    const rows = favors.getAllByRole('row')
    expect(rows).toHaveLength(5)
    expect(rows[1]).toHaveTextContent('Review the readiness probe timeout')
    expect(rows[1]).toHaveTextContent('Helped')
    expect(rows[3]).toHaveTextContent('Declined well')

    for (const name of ['Your reliability numbers', 'Your progression', 'Portfolio artifacts']) {
      const graded = await region(name)
      expect(section.contains(graded)).toBe(false)
      expect(graded.contains(section)).toBe(false)
      expect(graded).not.toHaveTextContent(/favor/i)
    }
    expect(await axeViolations()).toEqual([])
  })

  it('never shows a leaderboard or another learner: it asks only for the signed-in learner own records', async () => {
    const client = await playedClient(TWO_ATTEMPTS, {
      favors: FAVORS,
      gradeRecords: ARTIFACT_RECORDS,
    })
    const spied = Object.fromEntries(
      Object.entries(client).map(([name, call]) => [name, vi.fn(call)])
    )
    // The cast is needed because Object.fromEntries loses the method names the spies keep.
    renderReview(spied as unknown as ApiClient)

    const progression = within(await region('Your progression'))
    expect(progression.getAllByRole('row')).toHaveLength(1 + TWO_ATTEMPTS.length)

    const called = Object.entries(spied)
      .filter(([, spy]) => spy.mock.calls.length > 0)
      .map(([name]) => name)
      .sort()
    expect(called).toEqual(['getActReview', 'getSession', 'listFavors', 'listGradeRecords'])
    expect(spied.getActReview).toHaveBeenCalledWith(ACT.id)

    const labels = [
      ...screen.getAllByRole('heading'),
      ...screen.getAllByRole('columnheader'),
      ...screen.getAllByRole('term'),
      ...screen.getAllByRole('link'),
    ].map((element) => element.textContent)
    for (const label of labels) {
      expect(label).not.toMatch(
        /leaderboard|rank|percentile|peer|cohort|other learners|average learner|fastest|top \d/i
      )
    }
    expect(screen.queryByText(/alex-chen/)).not.toBeInTheDocument()
  })

  it('gives the same grades, unlocks and graded sections whatever the favors record is', async () => {
    const everyOutcome: readonly FavorRecord[] = [
      ...FAVORS,
      favor(5, 'ignored', 'Look at my flaky test'),
      favor(6, 'ignored', 'Cover my on-call shift'),
    ]
    const records = [[], FAVORS, everyOutcome] as const
    const views = []
    for (const favors of records) {
      const client = await playedClient(TWO_ATTEMPTS, { favors, gradeRecords: ARTIFACT_RECORDS })
      const grades = must(await client.getMe()).grades

      const map = render(
        <MemoryRouter>
          <ActsCourseMap course={COURSE} learner={{ status: 'signed_in', grades }} />
        </MemoryRouter>
      )
      const courseMap = map.container.innerHTML
      map.unmount()

      const review = render(
        inProviders(
          client,
          `/acts/${ACT.id}/review`,
          <Route path="/acts/:actId/review" element={<ActReviewPage />} />
        )
      )
      const graded = []
      for (const name of ['Your reliability numbers', 'Your progression', 'Portfolio artifacts']) {
        graded.push((await region(name)).textContent)
      }
      const favorRows = within(await region('Coworker favors')).queryAllByRole('row')
      review.unmount()

      views.push({
        grades,
        gradeRecords: must(await client.listGradeRecords()).grades,
        review: must(await client.getActReview(ACT.id)),
        courseMap,
        graded,
        favorRows: favorRows.length,
      })
    }

    const [none, some, all] = views.map((view) => ({ ...view, favorRows: 0 }))
    expect(some).toEqual(none)
    expect(all).toEqual(none)
    expect(none?.courseMap).toContain('Passed')
    expect(views.map((view) => view.favorRows)).toEqual([0, 5, 7])
  })

  it('opens from the course map of a signed-in learner and goes back to it by keyboard', async () => {
    const client = await playedClient(TWO_ATTEMPTS)
    const grades = must(await client.getMe()).grades
    render(
      inProviders(
        client,
        '/acts',
        <>
          <Route
            path="/acts"
            element={<ActsCourseMap course={COURSE} learner={{ status: 'signed_in', grades }} />}
          />
          <Route path="/acts/:actId/review" element={<ActReviewPage />} />
        </>
      )
    )
    const user = userEvent.setup()

    const link = screen.getByRole('link', { name: `Act ${ACT.number} review` })
    link.focus()
    await user.keyboard('{Enter}')
    await region('Your reliability numbers')

    const back = screen.getByRole('link', { name: 'Back to the course map' })
    back.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('heading', { level: 1, name: 'Course map' })).toBeInTheDocument()
  })

  it('offers no review link on the signed-out preview of the course map', () => {
    render(
      <MemoryRouter>
        <ActsCourseMap course={COURSE} />
      </MemoryRouter>
    )

    expect(screen.queryByRole('link', { name: /review$/ })).not.toBeInTheDocument()
  })

  it('asks a signed-out learner to sign in instead of showing an error', async () => {
    const client = createMemoryApiClient()
    must(await client.logout())
    renderReview(client)

    const note = await screen.findByRole('note')
    expect(note).toHaveTextContent('Your act review is private to you')
    expect(within(note).getByRole('link', { name: 'Sign in with GitHub' })).toHaveAttribute(
      'href',
      SIGN_IN_URL
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Coworker favors' })).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('leaves the sign-in link out when the site runs without an API to sign in to', async () => {
    const client = createMemoryApiClient()
    must(await client.logout())
    render(
      <ApiProvider client={client}>
        <MemoryRouter initialEntries={[`/acts/${ACT.id}/review`]}>
          <Routes>
            <Route path="/acts/:actId/review" element={<ActReviewPage />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    )

    expect(await screen.findByRole('note')).toHaveTextContent('needs you to be signed in')
    expect(screen.queryByRole('link', { name: /Sign in/ })).not.toBeInTheDocument()
  })

  it.each(['getActReview', 'listGradeRecords', 'listFavors', 'getSession'] as const)(
    'reports a failed %s and loads again from the keyboard',
    async (method) => {
      const memory = await playedClient(TWO_ATTEMPTS)
      const failing = { failed: false }
      const client: ApiClient = {
        ...memory,
        [method]: async () => {
          if (failing.failed) return memory[method](ACT.id)
          failing.failed = true
          return err(OFFLINE)
        },
      }
      const user = renderReview(client)

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Your act review could not be loaded: The network is down'
      )
      expect(await axeViolations()).toEqual([])

      screen.getByRole('button', { name: 'Try again' }).focus()
      await user.keyboard('{Enter}')

      await region('Your reliability numbers')
      expect(metric('Outages reviewed')).toHaveTextContent('2')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    }
  )

  it('shows the act in the address even when an earlier act answers late', async () => {
    const memory = await playedClient(TWO_ATTEMPTS)
    const late: { release?: () => void } = {}
    const client: ApiClient = {
      ...memory,
      getActReview: async (actId) => {
        if (actId === ACT.id) {
          await new Promise<void>((resolve) => {
            late.release = resolve
          })
        }
        return memory.getActReview(actId)
      },
    }
    render(
      inProviders(
        client,
        `/acts/${ACT.id}/review`,
        <Route
          path="/acts/:actId/review"
          element={
            <>
              <RouteLink to={`/acts/${NEXT_ACT.id}/review`}>Next act</RouteLink>
              <ActReviewPage />
            </>
          }
        />
      )
    )
    const user = userEvent.setup()

    await user.click(screen.getByRole('link', { name: 'Next act' }))
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: `Act ${NEXT_ACT.number} review: ${NEXT_ACT.title}`,
      })
    ).toBeInTheDocument()
    expect(
      within(await region('Your reliability numbers')).getByText(/No graded outages in this act/)
    ).toBeInTheDocument()

    present(late.release)()
    await Promise.resolve()
    expect(
      within(await region('Your reliability numbers')).getByText(/No graded outages in this act/)
    ).toBeInTheDocument()
    expect(screen.queryByText('Outages reviewed')).not.toBeInTheDocument()
  })

  it('says so when the address names no act', async () => {
    renderReview(createMemoryApiClient(), 'act-that-is-not-there')

    expect(screen.getByRole('heading', { level: 1, name: 'Act not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'course map' })).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('names the file and the field when the outline does not load', async () => {
    render(
      inProviders(
        createMemoryApiClient(),
        `/acts/${ACT.id}/review`,
        <Route
          path="/acts/:actId/review"
          element={
            <ActReviewPage
              outline={err([
                { file: 'outline/acts.json', field: 'acts.0.id', message: 'Required' },
              ])}
            />
          }
        />
      )
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the course outline')
    expect(screen.getByRole('alert')).toHaveTextContent('outline/acts.json')
    expect(await axeViolations()).toEqual([])
  })

  it('reads its act from the outline it is given', async () => {
    render(
      inProviders(
        createMemoryApiClient(),
        `/acts/${ACT.id}/review`,
        <Route
          path="/acts/:actId/review"
          element={<ActReviewPage outline={ok({ acts: [{ ...ACT, title: 'A renamed act' }] })} />}
        />
      )
    )

    expect(
      screen.getByRole('heading', { level: 1, name: `Act ${ACT.number} review: A renamed act` })
    ).toBeInTheDocument()
    await region('Your reliability numbers')
  })
})
