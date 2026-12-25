import { CommitShaSchema } from '@sra/domain/contract'
import { parseFavorId } from '@sra/domain/favors'
import { parseAttemptId, parseExerciseId, parseStakeholderId } from '@sra/domain/ids'
import { parseWith } from '@sra/domain/parse'
import { err, isOk, type Result } from '@sra/domain/result'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { ApiProvider, createMemoryApiClient, type ApiClient } from '../api'
import { PROGRESS_KEY } from '../progress/progress'
import { APP_STATE_KEY, AppStateProvider, type StorageLike } from '../state'
import { axeViolations } from '../test/axe'
import { AccountPage } from './AccountPage'

const SIGN_IN_URL = 'https://api.example.test/auth/github'
const GAME_KEY = 'feauxbernetes:v1'
const SIGNED_OUT = { kind: 'err', error: { code: 'unauthorized', message: 'Sign in required' } }
const OFFLINE = { code: 'network', message: 'The network is down' } as const

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) throw new Error('Expected valid test fixture')
  return result.value
}

const createFakeStorage = (): StorageLike & { readonly data: Record<string, string> } => {
  const data: Record<string, string> = {
    [PROGRESS_KEY]: '{"version":1,"lessons":{}}',
    [GAME_KEY]: '{"saved":"game"}',
  }
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value
    },
    removeItem: (key) => {
      delete data[key]
    },
  }
}

function renderAccount(client: ApiClient, signInUrl: string | undefined) {
  const storage = createFakeStorage()
  render(
    <ApiProvider client={client} signInUrl={signInUrl}>
      <AppStateProvider storage={storage} bootstrapSession={signInUrl !== undefined}>
        <AccountPage />
      </AppStateProvider>
    </ApiProvider>
  )
  return { storage, user: userEvent.setup() }
}

const signedInPage = async (client: ApiClient = createMemoryApiClient()) => {
  const view = renderAccount(client, SIGN_IN_URL)
  await screen.findByRole('heading', { name: 'GitHub identity' })
  return { client, ...view }
}

const expectBrowserSavesKept = (storage: { readonly data: Record<string, string> }) => {
  expect(storage.data[PROGRESS_KEY]).toBe('{"version":1,"lessons":{}}')
  expect(storage.data[GAME_KEY]).toBe('{"saved":"game"}')
}

describe('the account page', () => {
  it('says there are no accounts, and offers no sign-in, when no API is configured', async () => {
    const client = createMemoryApiClient()
    const { storage } = renderAccount(client, undefined)

    expect(screen.getByRole('heading', { name: 'Account', level: 1 })).toBeInTheDocument()
    expect(screen.getByText(/This copy of the academy has no accounts/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign in with GitHub' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Billing and entitlements' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'GitHub starter repository' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(/never stores cloud credentials, kubeconfigs or AI keys/)
    ).toBeInTheDocument()
    expect(storage.data[APP_STATE_KEY]).toBeUndefined()
    expect(await axeViolations()).toEqual([])
  })

  it('offers sign-in with GitHub to a visitor the API does not know', async () => {
    const client = createMemoryApiClient()
    await client.logout()
    const { storage } = renderAccount(client, SIGN_IN_URL)

    const signIn = await screen.findByRole('link', { name: 'Sign in with GitHub' })
    expect(signIn).toHaveAttribute('href', SIGN_IN_URL)
    expect(screen.getByText(/works without an account/)).toBeInTheDocument()
    expect(
      screen.getByText(/never stores cloud credentials, kubeconfigs or AI keys/)
    ).toBeInTheDocument()
    expectBrowserSavesKept(storage)
    expect(await axeViolations()).toEqual([])
  })

  it('shows the GitHub identity of a signed-in learner and keeps every token out of storage', async () => {
    const { storage } = await signedInPage()

    expect(screen.getByText('Local Learner')).toBeInTheDocument()
    expect(screen.getByText('@local-learner')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Sign out of all devices' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Delete account and data' })).toBeEnabled()
    expect(storage.data[APP_STATE_KEY]).toBeDefined()
    expect(JSON.stringify(storage.data)).not.toMatch(/csrf|token/i)
    expect(await axeViolations()).toEqual([])
  })

  it('shows a signed-in learner their entitlements and the billing actions', async () => {
    const { storage } = await signedInPage(
      createMemoryApiClient({
        entitlements: [{ capability: 'office_hours', grantedAt: 0 }],
      })
    )

    const billing = within(screen.getByRole('region', { name: 'Billing and entitlements' }))
    expect(await billing.findByText('office_hours')).toBeInTheDocument()
    expect(billing.getByText('Active')).toBeInTheDocument()
    expect(billing.getByRole('button', { name: 'Manage billing' })).toBeEnabled()
    expect(JSON.stringify(storage.data)).not.toMatch(/entitlement|office_hours|billing/i)
    expect(await axeViolations()).toEqual([])
  })

  it('shows no billing or repository setup panel to a visitor who is not signed in', async () => {
    const client = createMemoryApiClient()
    await client.logout()
    renderAccount(client, SIGN_IN_URL)
    await screen.findByRole('link', { name: 'Sign in with GitHub' })

    expect(
      screen.queryByRole('heading', { name: 'Billing and entitlements' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'GitHub starter repository' })
    ).not.toBeInTheDocument()
  })

  it('shows a signed-in learner their GitHub starter repository status and keeps tokens out of storage', async () => {
    const now = Date.UTC(2026, 11, 25, 15, 0, 0)
    const { storage } = await signedInPage(
      createMemoryApiClient({
        fork: {
          status: 'connected',
          repo: 'local-learner/sre-academy-template',
          lastSyncedAt: now - 60_000,
        },
        gradeRecords: [
          {
            component: 'prevention',
            exerciseId: must(parseExerciseId('outage-3-1')),
            outcome: 'passed',
            commitSha: must(parseWith(CommitShaSchema)('abcdef1'.padEnd(40, '0'))),
            gradedBy: 'api',
            gradedAt: now - 120_000,
          },
        ],
        favors: [
          {
            id: must(parseFavorId('favor-1')),
            attemptId: must(parseAttemptId('attempt-1')),
            coworkerId: must(parseStakeholderId('alex-chen')),
            ask: 'PR #7: Add alert inhibition rule',
            outcome: 'helped',
            recordedAt: now - 180_000,
          },
        ],
        now: () => now,
      })
    )

    const repoCard = within(screen.getByRole('region', { name: 'GitHub starter repository' }))
    expect(await repoCard.findByText('Connected')).toBeInTheDocument()
    expect(repoCard.getByText('local-learner/sre-academy-template')).toBeInTheDocument()
    expect(repoCard.getByText('abcdef1')).toBeInTheDocument()
    expect(repoCard.getByText('PR #7: Add alert inhibition rule')).toBeInTheDocument()
    expect(JSON.stringify(storage.data)).not.toMatch(/csrf|token|sre-academy-template/i)
    expect(await axeViolations()).toEqual([])
  })

  it.each(['Sign out', 'Sign out of all devices'])(
    'ends the session on "%s" and leaves the browser-only saves alone',
    async (name) => {
      const { client, storage, user } = await signedInPage()

      await user.click(screen.getByRole('button', { name }))

      expect(await screen.findByRole('link', { name: 'Sign in with GitHub' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'GitHub identity' })).not.toBeInTheDocument()
      expect(await client.getSession()).toEqual(SIGNED_OUT)
      expect(storage.data[APP_STATE_KEY]).toBeUndefined()
      expectBrowserSavesKept(storage)
      expect(await axeViolations()).toEqual([])
    }
  )

  it('calls the all-devices endpoint for "Sign out of all devices"', async () => {
    const calls: string[] = []
    const memory = createMemoryApiClient()
    const { user } = await signedInPage({
      ...memory,
      logout: () => {
        calls.push('logout')
        return memory.logout()
      },
      logoutAll: () => {
        calls.push('logoutAll')
        return memory.logoutAll()
      },
    })

    await user.click(screen.getByRole('button', { name: 'Sign out of all devices' }))

    await screen.findByRole('link', { name: 'Sign in with GitHub' })
    expect(calls).toEqual(['logoutAll'])
  })

  it('deletes the account only after the learner types their login in the dialog', async () => {
    const { client, storage, user } = await signedInPage()

    await user.click(screen.getByRole('button', { name: 'Delete account and data' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete account and data' })
    const confirm = within(dialog).getByRole('button', { name: 'Delete my account and data' })
    expect(confirm).toBeDisabled()
    expect(await axeViolations()).toEqual([])

    await user.type(within(dialog).getByLabelText('Type local-learner to confirm'), 'local')
    expect(confirm).toBeDisabled()
    expect((await client.getSession()).kind).toBe('ok')

    await user.type(within(dialog).getByLabelText('Type local-learner to confirm'), '-learner')
    expect(confirm).toBeEnabled()
    await user.click(confirm)

    expect(await screen.findByRole('link', { name: 'Sign in with GitHub' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await client.getSession()).toEqual(SIGNED_OUT)
    expect(storage.data[APP_STATE_KEY]).toBeUndefined()
    expectBrowserSavesKept(storage)
    expect(await axeViolations()).toEqual([])
  })

  it('keeps the account when the delete dialog is canceled', async () => {
    const { client, user } = await signedInPage()

    await user.click(screen.getByRole('button', { name: 'Delete account and data' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Type local-learner to confirm'), 'local-learner')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect((await client.getSession()).kind).toBe('ok')

    await user.click(screen.getByRole('button', { name: 'Delete account and data' }))
    expect(screen.getByLabelText('Type local-learner to confirm')).toHaveValue('')
  })

  it('says so when signing out or deleting fails, and stays signed in', async () => {
    const { user } = await signedInPage({
      ...createMemoryApiClient(),
      logout: async () => err(OFFLINE),
      deleteAccount: async () => err(OFFLINE),
    })

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Signing out failed: The network is down'
    )
    expect(screen.getByRole('heading', { name: 'GitHub identity' })).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Delete account and data' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Type local-learner to confirm'), 'local-learner')
    await user.click(within(dialog).getByRole('button', { name: 'Delete my account and data' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Deleting your account failed: The network is down'
    )
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'GitHub identity' })).toBeInTheDocument()
  })

  it('reports a session that could not be loaded and loads it on a retry', async () => {
    const memory = createMemoryApiClient()
    const answers = [err({ code: 'server_error', message: 'Session store down' } as const)]
    const { user } = renderAccount(
      { ...memory, getSession: async () => answers.shift() ?? memory.getSession() },
      SIGN_IN_URL
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your account could not be loaded: Session store down'
    )
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('@local-learner')).toBeInTheDocument()
  })

  it('says it is checking while the session loads', async () => {
    const memory = createMemoryApiClient()
    renderAccount({ ...memory, getSession: () => new Promise(() => {}) }, SIGN_IN_URL)

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Checking whether you are signed in'
    )
  })
})
