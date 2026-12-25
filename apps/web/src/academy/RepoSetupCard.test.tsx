import {
  CommitShaSchema,
  type FavorRecord,
  type ForkConnection,
  type GradeRecord,
} from '@sra/domain/contract'
import { parseFavorId } from '@sra/domain/favors'
import {
  parseAttemptId,
  parseExerciseId,
  parseLectureId,
  parseStakeholderId,
} from '@sra/domain/ids'
import { parseWith } from '@sra/domain/parse'
import { err, isOk, type Result } from '@sra/domain/result'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiProvider, createMemoryApiClient, type ApiClient } from '../api'
import { axeViolations } from '../test/axe'
import { RepoSetupCard, type RepoSetupCardProps } from './RepoSetupCard'

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected valid test fixture')
  return result.value
}

const NOW = Date.UTC(2026, 11, 25, 15, 0, 0)
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const OFFLINE = { code: 'network', message: 'The network is down' } as const

const CONNECTED_FORK: ForkConnection = {
  status: 'connected',
  repo: 'ada-lovelace/sre-academy-template',
  lastSyncedAt: NOW - 15 * MINUTE,
}

const parseCommitSha = parseWith(CommitShaSchema)
const SHA_OUTAGE = must(parseCommitSha('a1b2c3d'.padEnd(40, '0')))
const SHA_POSTMORTEM = must(parseCommitSha('d4e5f60'.padEnd(40, '1')))
const SHA_PREVENTION = must(parseCommitSha('9876543'.padEnd(40, '2')))
const SHA_EXERCISE = must(parseCommitSha('1122334'.padEnd(40, '3')))
const SHA_QUIZ = must(parseCommitSha('5566778'.padEnd(40, '4')))

const SAMPLE_GRADES: readonly GradeRecord[] = [
  {
    component: 'exercise',
    exerciseId: must(parseExerciseId('practice-1-1')),
    outcome: 'passed',
    commitSha: SHA_EXERCISE,
    gradedBy: 'api',
    gradedAt: NOW - 3 * DAY,
  },
  {
    component: 'outage',
    exerciseId: must(parseExerciseId('outage-1-1')),
    outcome: 'failed',
    commitSha: SHA_OUTAGE,
    gradedBy: 'api',
    gradedAt: NOW - 2 * HOUR,
  },
  {
    component: 'postmortem',
    exerciseId: must(parseExerciseId('outage-1-1')),
    outcome: 'passed',
    commitSha: SHA_POSTMORTEM,
    gradedBy: 'api',
    gradedAt: NOW - 45 * MINUTE,
  },
  {
    component: 'prevention',
    exerciseId: must(parseExerciseId('outage-3-1')),
    outcome: 'passed',
    commitSha: SHA_PREVENTION,
    gradedBy: 'api',
    gradedAt: NOW - 5 * MINUTE,
  },
  {
    component: 'lecture_quiz',
    lectureId: must(parseLectureId('lecture-1-1')),
    outcome: 'passed',
    commitSha: SHA_QUIZ,
    gradedBy: 'api',
    gradedAt: NOW - 30 * 1_000,
  },
  {
    component: 'exercise',
    exerciseId: must(parseExerciseId('practice-no-commit')),
    outcome: 'passed',
    gradedBy: 'api',
    gradedAt: NOW - MINUTE,
  },
]

const SAMPLE_FAVORS: readonly FavorRecord[] = [
  {
    id: must(parseFavorId('favor-1')),
    attemptId: must(parseAttemptId('attempt-1')),
    coworkerId: must(parseStakeholderId('alex-chen')),
    ask: 'PR #12: Review readiness probe timeout increase',
    outcome: 'helped',
    recordedAt: NOW - 2 * HOUR,
  },
  {
    id: must(parseFavorId('favor-2')),
    attemptId: must(parseAttemptId('attempt-2')),
    coworkerId: must(parseStakeholderId('taylor-brooks')),
    ask: 'Ticket #44: Customer checkout timeouts in eu-west',
    outcome: 'taught',
    recordedAt: NOW - 20 * MINUTE,
  },
  {
    id: must(parseFavorId('favor-3')),
    attemptId: must(parseAttemptId('attempt-3')),
    coworkerId: must(parseStakeholderId('morgan-diaz')),
    ask: 'PR #15: Skip canary check for urgent copy change',
    outcome: 'declined_well',
    recordedAt: NOW - DAY,
  },
  {
    id: must(parseFavorId('favor-4')),
    attemptId: must(parseAttemptId('attempt-4')),
    coworkerId: must(parseStakeholderId('priya-nair')),
    ask: 'Ticket #51: Alert noise follow-up on staging queue',
    outcome: 'ignored',
    recordedAt: NOW - 4 * DAY,
  },
]

function renderCard(
  client: ApiClient,
  props: Omit<RepoSetupCardProps, 'readNow'> & { readonly now?: number } = {}
) {
  const { now = NOW, templateRepoUrl, githubAppInstallUrl } = props
  const result = render(
    <ApiProvider client={client} signInUrl="https://api.example.test/auth/github">
      <RepoSetupCard
        readNow={() => now}
        templateRepoUrl={templateRepoUrl}
        githubAppInstallUrl={githubAppInstallUrl}
      />
    </ApiProvider>
  )
  return { ...result, user: userEvent.setup() }
}

describe('the GitHub repository setup card', () => {
  it('guides a disconnected learner through forking or private-copying the template and installing the App', async () => {
    const { container } = renderCard(
      createMemoryApiClient({ fork: { status: 'not_connected' }, now: () => NOW })
    )

    expect(screen.getByRole('status')).toHaveTextContent('Checking your repository connection')
    expect(await screen.findByText('Not connected')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'GitHub starter repository', level: 2 })
    ).toBeInTheDocument()
    expect(screen.getAllByText('sre-academy-template').length).toBeGreaterThan(0)
    expect(screen.getByText(/private repository copy from the template/i)).toBeInTheDocument()
    expect(
      screen.getByText(
        /reads your connected repository and opens issues and pull requests only — never cloud credentials, kubeconfigs, or AI keys/i
      )
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /never asks for, accepts, or stores a GitHub token, cloud credential, kubeconfig, or AI key/i
      )
    ).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(container.querySelectorAll('input, textarea, select, iframe, form')).toHaveLength(0)
    expect(await axeViolations()).toEqual([])
  })

  it('renders external setup links only when configured URLs are supplied', async () => {
    renderCard(createMemoryApiClient({ fork: { status: 'not_connected' }, now: () => NOW }), {
      templateRepoUrl: 'https://github.example.test/org/sre-academy-template',
      githubAppInstallUrl: 'https://github.example.test/apps/sra/installations/new',
    })

    const templateLink = await screen.findByRole('link', { name: /Open sre-academy-template/ })
    const appLink = screen.getByRole('link', { name: /Install academy GitHub App/ })
    expect(templateLink).toHaveAttribute(
      'href',
      'https://github.example.test/org/sre-academy-template'
    )
    expect(templateLink).toHaveAttribute('target', '_blank')
    expect(appLink).toHaveAttribute(
      'href',
      'https://github.example.test/apps/sra/installations/new'
    )
    expect(appLink).toHaveAttribute('target', '_blank')
    expect(await axeViolations()).toEqual([])
  })

  it('shows the connected repository, injected-clock sync timestamp, commit-linked grades, and coworker PRs/tickets', async () => {
    const { container } = renderCard(
      createMemoryApiClient({
        fork: CONNECTED_FORK,
        gradeRecords: SAMPLE_GRADES,
        favors: SAMPLE_FAVORS,
        now: () => NOW,
      })
    )

    expect(await screen.findByText('Connected')).toBeInTheDocument()
    expect(screen.getByText('ada-lovelace/sre-academy-template')).toBeInTheDocument()
    expect(screen.getByText('15 minutes ago (2026-12-25 14:45 UTC)')).toBeInTheDocument()
    expect(
      screen.getByText(
        /reads your connected repository and opens issues and pull requests only — never cloud credentials, kubeconfigs, or AI keys/i
      )
    ).toBeInTheDocument()

    const gradesRegion = screen.getByRole('region', { name: 'Recent commit-linked grades' })
    const gradeRows = within(gradesRegion).getAllByRole('row')
    expect(gradeRows).toHaveLength(6)
    expect(gradeRows[1]).toHaveTextContent('lecture-1-1')
    expect(gradeRows[1]).toHaveTextContent('Lecture quiz')
    expect(gradeRows[1]).toHaveTextContent('5566778')
    expect(gradeRows[1]).toHaveTextContent('just now')
    expect(gradeRows[2]).toHaveTextContent('outage-3-1')
    expect(gradeRows[2]).toHaveTextContent('Prevention')
    expect(gradeRows[2]).toHaveTextContent('9876543')
    expect(gradeRows[2]).toHaveTextContent('5 minutes ago')
    expect(gradeRows[3]).toHaveTextContent('Postmortem')
    expect(gradeRows[4]).toHaveTextContent('Outage')
    expect(gradeRows[4]).toHaveTextContent('Failed')
    expect(gradeRows[4]).toHaveTextContent('2 hours ago')
    expect(gradeRows[5]).toHaveTextContent('practice-1-1')
    expect(gradeRows[5]).toHaveTextContent('Exercise')
    expect(gradeRows[5]).toHaveTextContent('3 days ago')
    expect(within(gradesRegion).queryByText('practice-no-commit')).not.toBeInTheDocument()

    const favorsRegion = screen.getByRole('region', {
      name: 'Recent coworker PRs and scripted customer tickets',
    })
    const favorRows = within(favorsRegion).getAllByRole('row')
    expect(favorRows).toHaveLength(5)
    expect(favorRows[1]).toHaveTextContent('taylor-brooks')
    expect(favorRows[1]).toHaveTextContent('Ticket #44: Customer checkout timeouts in eu-west')
    expect(favorRows[1]).toHaveTextContent('Taught')
    expect(favorRows[2]).toHaveTextContent('alex-chen')
    expect(favorRows[2]).toHaveTextContent('PR #12: Review readiness probe timeout increase')
    expect(favorRows[2]).toHaveTextContent('Helped')
    expect(favorRows[3]).toHaveTextContent('morgan-diaz')
    expect(favorRows[3]).toHaveTextContent('Declined well')
    expect(favorRows[3]).toHaveTextContent('1 day ago')
    expect(favorRows[4]).toHaveTextContent('priya-nair')
    expect(favorRows[4]).toHaveTextContent('Ignored')
    expect(screen.getByText(/never count as grades/i)).toBeInTheDocument()
    expect(container.querySelectorAll('input, textarea, select, iframe, form')).toHaveLength(0)
    expect(await axeViolations()).toEqual([])
  })

  it('shows empty states when connected with no commit-linked grades or coworker requests yet', async () => {
    renderCard(
      createMemoryApiClient({
        fork: { status: 'connected', repo: 'ada/sre-academy-template', lastSyncedAt: NOW - MINUTE },
        gradeRecords: [],
        favors: [],
        now: () => NOW,
      })
    )

    expect(await screen.findByText('Connected')).toBeInTheDocument()
    expect(screen.getByText('1 minute ago (2026-12-25 14:59 UTC)')).toBeInTheDocument()
    expect(screen.getByText(/No commit-linked grades yet/)).toBeInTheDocument()
    expect(
      screen.getByText(/No coworker PRs or scripted customer tickets recorded yet/)
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('formats singular hour relative timestamps from the injected clock', async () => {
    renderCard(
      createMemoryApiClient({
        fork: { status: 'connected', repo: 'ada/sre-academy-template', lastSyncedAt: NOW - HOUR },
        now: () => NOW,
      })
    )

    expect(await screen.findByText('1 hour ago (2026-12-25 14:00 UTC)')).toBeInTheDocument()
  })

  it('refreshes via keyboard from not_connected to connected when the GitHub App is installed', async () => {
    const disconnected = createMemoryApiClient({
      fork: { status: 'not_connected' },
      now: () => NOW,
    })
    const connected = createMemoryApiClient({
      fork: CONNECTED_FORK,
      gradeRecords: SAMPLE_GRADES.slice(0, 1),
      favors: SAMPLE_FAVORS.slice(0, 1),
      now: () => NOW,
    })
    const getSession = vi
      .fn<ApiClient['getSession']>()
      .mockImplementationOnce(() => disconnected.getSession())
      .mockImplementation(() => connected.getSession())

    const { user } = renderCard({
      ...connected,
      getSession,
    })

    const refreshButton = await screen.findByRole('button', { name: 'Refresh status' })
    refreshButton.focus()
    expect(refreshButton).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(await screen.findByText('Connected')).toBeInTheDocument()
    expect(screen.getByText('ada-lovelace/sre-academy-template')).toBeInTheDocument()
    expect(screen.getByText('PR #12: Review readiness probe timeout increase')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('keeps connected details visible and disables Refresh while a manual refresh is in flight', async () => {
    type SessionResult = Awaited<ReturnType<ApiClient['getSession']>>
    const memory = createMemoryApiClient({ fork: CONNECTED_FORK, now: () => NOW })
    const pending: ((value: SessionResult) => void)[] = []
    const getSession = vi
      .fn<ApiClient['getSession']>()
      .mockImplementationOnce(() => memory.getSession())
      .mockImplementationOnce(
        () =>
          new Promise<SessionResult>((resolve) => {
            pending.push(resolve)
          })
      )

    const { user } = renderCard({ ...memory, getSession })

    const refresh = await screen.findByRole('button', { name: 'Refresh status' })
    await user.click(refresh)

    expect(screen.getByRole('button', { name: 'Refreshing…' })).toBeDisabled()
    expect(screen.getByText('ada-lovelace/sre-academy-template')).toBeInTheDocument()

    const refreshedSession = await memory.getSession()
    pending.forEach((resolve) => resolve(refreshedSession))

    expect(await screen.findByRole('button', { name: 'Refresh status' })).toBeEnabled()
  })

  it('reports session loading failure and recovers on Try again', async () => {
    const memory = createMemoryApiClient({ fork: CONNECTED_FORK, now: () => NOW })
    const getSession = vi
      .fn<ApiClient['getSession']>()
      .mockResolvedValueOnce(err(OFFLINE))
      .mockImplementation(() => memory.getSession())

    const { user } = renderCard({ ...memory, getSession })

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your repository status could not be loaded: The network is down'
    )
    expect(screen.getByText('Unavailable')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Connected')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows independent error alerts when commit grades or coworker tickets fail to load', async () => {
    const memory = createMemoryApiClient({ fork: CONNECTED_FORK, now: () => NOW })
    renderCard({
      ...memory,
      listGradeRecords: async () => err(OFFLINE),
      listFavors: async () => err({ code: 'server_error', message: 'Favors feed unavailable' }),
    })

    expect(await screen.findByText('Connected')).toBeInTheDocument()
    const alerts = screen.getAllByRole('alert')
    expect(alerts).toHaveLength(2)
    expect(alerts[0]).toHaveTextContent(
      'Commit-linked grades could not be loaded: The network is down'
    )
    expect(alerts[1]).toHaveTextContent(
      'Coworker PRs and tickets could not be loaded: Favors feed unavailable'
    )
    expect(await axeViolations()).toEqual([])
  })
})
