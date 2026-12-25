import type { Entitlement } from '@sra/domain/entitlements'
import { err } from '@sra/domain/result'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiProvider, createMemoryApiClient, type ApiClient } from '../api'
import { axeViolations } from '../test/axe'
import { BillingPanel } from './BillingPanel'

const NOW = 1_800_000_000_000
const DAY = 86_400_000
const OFFLINE = { code: 'network', message: 'The network is down' } as const

const OPEN_ENDED: Entitlement = { capability: 'office_hours', grantedAt: NOW - DAY }
const EXPIRING: Entitlement = {
  capability: 'graded_finals',
  grantedAt: NOW - DAY,
  expiresAt: NOW + DAY,
}
const LAPSED: Entitlement = {
  capability: 'certificate_review',
  grantedAt: NOW - 2 * DAY,
  expiresAt: NOW - DAY,
}

type PortalResult = Awaited<ReturnType<ApiClient['createBillingPortalSession']>>

const memoryClient = (entitlements: readonly Entitlement[] = []) =>
  createMemoryApiClient({ entitlements, now: () => NOW })

function renderPanel(client: ApiClient, now = NOW) {
  const navigate = vi.fn<(url: string) => void>()
  render(
    <ApiProvider client={client} signInUrl="https://api.example.test/auth/github">
      <BillingPanel readNow={() => now} navigate={navigate} />
    </ApiProvider>
  )
  return { navigate, user: userEvent.setup() }
}

const row = async (capability: string) => {
  const list = await screen.findByRole('list', { name: 'Entitlements' })
  const item = within(list)
    .getAllByRole('listitem')
    .find((candidate) => within(candidate).queryByText(capability))
  if (!item) throw new Error(`no row for ${capability}`)
  return within(item)
}

describe('the billing panel', () => {
  it('tells a learner with no entitlements that nothing needs one, and offers no checkout', async () => {
    renderPanel(memoryClient())

    expect(screen.getByRole('status')).toHaveTextContent('Loading your entitlements')
    expect(await screen.findByText(/Your account holds no entitlements/)).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Entitlements' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /checkout/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Manage billing' })).toBeEnabled()
    expect(await axeViolations()).toEqual([])
  })

  it('lists each capability with whether it is active and when it expires', async () => {
    renderPanel(memoryClient([OPEN_ENDED, EXPIRING, LAPSED]))

    const openEnded = await row('office_hours')
    expect(openEnded.getByText('Active')).toBeInTheDocument()
    expect(openEnded.getByText('No expiry')).toBeInTheDocument()
    expect(openEnded.queryByRole('button')).not.toBeInTheDocument()

    const expiring = await row('graded_finals')
    expect(expiring.getByText('Active')).toBeInTheDocument()
    expect(expiring.getByText('Expires Jan 16, 2027 (UTC)')).toBeInTheDocument()
    expect(expiring.queryByRole('button')).not.toBeInTheDocument()

    const lapsed = await row('certificate_review')
    expect(lapsed.getByText('Not active')).toBeInTheDocument()
    expect(
      lapsed.getByRole('button', { name: 'Continue to checkout for certificate_review' })
    ).toBeEnabled()
    expect(await axeViolations()).toEqual([])
  })

  it.each([
    ['active in the last millisecond before the expiry', NOW + DAY - 1, 'Active'],
    ['not active at the expiry', NOW + DAY, 'Not active'],
    ['not active before it is granted', NOW - DAY - 1, 'Not active'],
  ])('shows an entitlement as %s', async (_name, now, status) => {
    renderPanel(memoryClient([EXPIRING]), now)

    expect((await row('graded_finals')).getByText(status)).toBeInTheDocument()
  })

  it('shows one row for a renewed capability, with the latest expiry', async () => {
    const renewed = { ...LAPSED, grantedAt: NOW - DAY, expiresAt: NOW + 2 * DAY }
    const longer = { ...renewed, expiresAt: NOW + 3 * DAY }
    renderPanel(memoryClient([LAPSED, renewed, longer]))

    const renewedRow = await row('certificate_review')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(renewedRow.getByText('Active')).toBeInTheDocument()
    expect(renewedRow.getByText('Expires Jan 18, 2027 (UTC)')).toBeInTheDocument()
  })

  it('prefers no expiry when one active entitlement for the capability is open-ended', async () => {
    renderPanel(memoryClient([{ ...OPEN_ENDED, expiresAt: NOW + DAY }, OPEN_ENDED]))

    expect((await row('office_hours')).getByText('No expiry')).toBeInTheDocument()
  })

  it('follows the checkout URL the API returns for a lapsed capability', async () => {
    const { navigate, user } = renderPanel(memoryClient([LAPSED]))

    await user.click((await row('certificate_review')).getByRole('button'))

    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      'https://billing.example.test/checkout?capability=certificate_review'
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('follows the billing portal URL the API returns', async () => {
    const { navigate, user } = renderPanel(memoryClient())

    await user.click(await screen.findByRole('button', { name: 'Manage billing' }))

    expect(navigate).toHaveBeenCalledExactlyOnceWith('https://billing.example.test/portal')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says it is opening the page and disables both actions while the API answers', async () => {
    const answers: ((result: PortalResult) => void)[] = []
    const answer = new Promise<PortalResult>((resolve) => {
      answers.push(resolve)
    })
    const { navigate, user } = renderPanel({
      ...memoryClient([LAPSED]),
      createBillingPortalSession: () => answer,
    })
    const checkout = (await row('certificate_review')).getByRole('button')

    await user.click(screen.getByRole('button', { name: 'Manage billing' }))

    expect(screen.getByRole('status')).toHaveTextContent('Opening the billing portal…')
    expect(screen.getByRole('button', { name: 'Manage billing' })).toBeDisabled()
    expect(checkout).toBeDisabled()
    expect(navigate).not.toHaveBeenCalled()
    expect(await axeViolations()).toEqual([])

    answers.forEach((resolve) =>
      resolve({ kind: 'ok', value: { url: 'https://billing.example.test/portal' } })
    )

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce())
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('reports a checkout the API refuses, goes nowhere, and lets the learner try again', async () => {
    const memory = memoryClient([LAPSED])
    const createCheckoutSession = vi
      .fn<ApiClient['createCheckoutSession']>()
      .mockResolvedValueOnce(err(OFFLINE))
      .mockImplementation(memory.createCheckoutSession)
    const { navigate, user } = renderPanel({ ...memory, createCheckoutSession })
    const checkout = (await row('certificate_review')).getByRole('button')

    await user.click(checkout)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Opening checkout for certificate_review failed: The network is down'
    )
    expect(navigate).not.toHaveBeenCalled()
    expect(checkout).toBeEnabled()
    expect(await axeViolations()).toEqual([])

    await user.click(checkout)

    expect(navigate).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('reports a billing portal the API refuses and goes nowhere', async () => {
    const { navigate, user } = renderPanel({
      ...memoryClient(),
      createBillingPortalSession: async () => err(OFFLINE),
    })

    await user.click(await screen.findByRole('button', { name: 'Manage billing' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Opening the billing portal failed: The network is down'
    )
    expect(navigate).not.toHaveBeenCalled()
  })

  it('reports entitlements that could not be loaded and loads them on a retry', async () => {
    const memory = memoryClient([OPEN_ENDED])
    const listEntitlements = vi
      .fn<ApiClient['listEntitlements']>()
      .mockResolvedValueOnce(err(OFFLINE))
      .mockImplementation(memory.listEntitlements)
    const { user } = renderPanel({ ...memory, listEntitlements })

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your entitlements could not be loaded: The network is down'
    )
    expect(screen.queryByRole('list', { name: 'Entitlements' })).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect((await row('office_hours')).getByText('Active')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('has no field of any kind, so no card detail can be typed into the academy', async () => {
    const { container } = render(
      <ApiProvider client={memoryClient([OPEN_ENDED, LAPSED])} signInUrl={undefined}>
        <BillingPanel readNow={() => NOW} navigate={() => undefined} />
      </ApiProvider>
    )
    await row('office_hours')

    expect(container.querySelectorAll('input, textarea, select, iframe, form')).toHaveLength(0)
    expect(screen.getByText(/never asks for, sees or stores card details/)).toBeInTheDocument()
  })
})
