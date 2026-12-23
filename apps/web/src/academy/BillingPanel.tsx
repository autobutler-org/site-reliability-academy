import { useCallback, useEffect, useReducer } from 'react'

import type { ApiError } from '@sra/domain/contract'
import { isActive, type Capability, type Entitlement } from '@sra/domain/entitlements'
import { assertNever } from '@sra/domain/exhaustive'
import type { Result } from '@sra/domain/result'

import { useApi, type ApiClient } from '../api'
import { Badge, Button, EntitlementGate, Heading } from '../ui'
import styles from './BillingPanel.module.css'
import { defaultNow, useClock } from './useClock'

type RedirectTarget =
  { readonly kind: 'portal' } | { readonly kind: 'checkout'; readonly capability: Capability }

type EntitlementsState =
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly entitlements: readonly Entitlement[] }
  | { readonly status: 'failed'; readonly error: ApiError }

type RedirectState =
  | { readonly status: 'idle' }
  | { readonly status: 'pending'; readonly target: RedirectTarget }
  | { readonly status: 'failed'; readonly target: RedirectTarget; readonly error: ApiError }

type BillingState = {
  readonly entitlements: EntitlementsState
  readonly redirect: RedirectState
}

type BillingEvent =
  | { readonly type: 'entitlements_requested' }
  | { readonly type: 'entitlements_loaded'; readonly entitlements: readonly Entitlement[] }
  | { readonly type: 'entitlements_failed'; readonly error: ApiError }
  | { readonly type: 'redirect_requested'; readonly target: RedirectTarget }
  | { readonly type: 'redirect_followed' }
  | { readonly type: 'redirect_failed'; readonly target: RedirectTarget; readonly error: ApiError }

const INITIAL_STATE: BillingState = {
  entitlements: { status: 'loading' },
  redirect: { status: 'idle' },
}

const update = (state: BillingState, event: BillingEvent): BillingState => {
  switch (event.type) {
    case 'entitlements_requested':
      return { ...state, entitlements: { status: 'loading' } }
    case 'entitlements_loaded':
      return { ...state, entitlements: { status: 'loaded', entitlements: event.entitlements } }
    case 'entitlements_failed':
      return { ...state, entitlements: { status: 'failed', error: event.error } }
    case 'redirect_requested':
      return { ...state, redirect: { status: 'pending', target: event.target } }
    case 'redirect_followed':
      return { ...state, redirect: { status: 'idle' } }
    case 'redirect_failed':
      return {
        ...state,
        redirect: { status: 'failed', target: event.target, error: event.error },
      }
    default:
      return assertNever(event)
  }
}

const requestRedirect = (
  api: ApiClient,
  target: RedirectTarget
): Promise<Result<{ readonly url: string }, ApiError>> => {
  switch (target.kind) {
    case 'portal':
      return api.createBillingPortalSession()
    case 'checkout':
      return api.createCheckoutSession({ capability: target.capability })
    default:
      return assertNever(target)
  }
}

function useBilling(api: ApiClient, navigate: (url: string) => void) {
  const [state, dispatch] = useReducer(update, INITIAL_STATE)

  const load = useCallback(async () => {
    const result = await api.listEntitlements()
    dispatch(
      result.kind === 'ok'
        ? { type: 'entitlements_loaded', entitlements: result.value.entitlements }
        : { type: 'entitlements_failed', error: result.error }
    )
  }, [api])

  useEffect(() => {
    void load()
  }, [load])

  const reload = () => {
    dispatch({ type: 'entitlements_requested' })
    void load()
  }

  const redirect = async (target: RedirectTarget) => {
    dispatch({ type: 'redirect_requested', target })
    const result = await requestRedirect(api, target)
    if (result.kind === 'err') {
      dispatch({ type: 'redirect_failed', target, error: result.error })
      return
    }
    dispatch({ type: 'redirect_followed' })
    navigate(result.value.url)
  }

  return { state, reload, redirect }
}

const describeTarget = (target: RedirectTarget): string => {
  switch (target.kind) {
    case 'portal':
      return 'the billing portal'
    case 'checkout':
      return `checkout for ${target.capability}`
    default:
      return assertNever(target)
  }
}

const uniqueCapabilities = (entitlements: readonly Entitlement[]): readonly Capability[] => [
  ...new Set(entitlements.map((entitlement) => entitlement.capability)),
]

const activeExpiry = (
  entitlements: readonly Entitlement[],
  capability: Capability,
  now: number
): number | undefined => {
  const active = entitlements.filter(
    (entitlement) => entitlement.capability === capability && isActive(entitlement, now)
  )
  const expiries = active.flatMap((entitlement) =>
    entitlement.expiresAt === undefined ? [] : [entitlement.expiresAt]
  )
  return expiries.length < active.length ? undefined : Math.max(...expiries)
}

const formatDate = (at: number): string =>
  new Date(at).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })

function ActiveStatus({ expiresAt }: { readonly expiresAt: number | undefined }) {
  return (
    <>
      <Badge tone="success">Active</Badge>
      <span className={styles.detail}>
        {expiresAt === undefined ? 'No expiry' : `Expires ${formatDate(expiresAt)} (UTC)`}
      </span>
    </>
  )
}

function EntitlementList({
  entitlements,
  now,
  busy,
  onCheckout,
}: {
  readonly entitlements: readonly Entitlement[]
  readonly now: number
  readonly busy: boolean
  readonly onCheckout: (capability: Capability) => void
}) {
  const capabilities = uniqueCapabilities(entitlements)

  if (capabilities.length === 0) {
    return (
      <p className={styles.paragraph}>
        Your account holds no entitlements. Everything you can read and play today works without
        one.
      </p>
    )
  }

  return (
    <ul className={styles.list} aria-label="Entitlements">
      {capabilities.map((capability) => (
        <li key={capability} className={styles.row}>
          <span className={styles.capability}>{capability}</span>
          <EntitlementGate
            entitlements={entitlements}
            capability={capability}
            now={now}
            fallback={
              <>
                <Badge>Not active</Badge>
                <Button
                  variant="secondary"
                  size="small"
                  disabled={busy}
                  aria-label={`Continue to checkout for ${capability}`}
                  onClick={() => onCheckout(capability)}
                >
                  Continue to checkout
                </Button>
              </>
            }
          >
            <ActiveStatus expiresAt={activeExpiry(entitlements, capability, now)} />
          </EntitlementGate>
        </li>
      ))}
    </ul>
  )
}

export type BillingPanelProps = {
  readonly readNow?: () => number
  readonly navigate?: (url: string) => void
}

const followRedirect = (url: string): void => {
  window.location.assign(url)
}

export function BillingPanel({
  readNow = defaultNow,
  navigate = followRedirect,
}: BillingPanelProps) {
  const api = useApi()
  const now = useClock(true, readNow)
  const { state, reload, redirect } = useBilling(api, navigate)
  const { entitlements } = state
  const busy = state.redirect.status === 'pending'

  return (
    <section aria-labelledby="account-billing" className={styles.section}>
      <Heading level={2} id="account-billing">
        Billing and entitlements
      </Heading>
      {entitlements.status === 'loading' && (
        <p role="status" className={styles.paragraph}>
          Loading your entitlements…
        </p>
      )}
      {entitlements.status === 'failed' && (
        <>
          <p role="alert" className={styles.error}>
            Your entitlements could not be loaded: {entitlements.error.message}
          </p>
          <div className={styles.actions}>
            <Button variant="secondary" onClick={reload}>
              Try again
            </Button>
          </div>
        </>
      )}
      {entitlements.status === 'loaded' && (
        <EntitlementList
          entitlements={entitlements.entitlements}
          now={now}
          busy={busy}
          onCheckout={(capability) => void redirect({ kind: 'checkout', capability })}
        />
      )}
      <div className={styles.actions}>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void redirect({ kind: 'portal' })}
        >
          Manage billing
        </Button>
      </div>
      {state.redirect.status === 'pending' && (
        <p role="status" className={styles.paragraph}>
          Opening {describeTarget(state.redirect.target)}…
        </p>
      )}
      {state.redirect.status === 'failed' && (
        <p role="alert" className={styles.error}>
          Opening {describeTarget(state.redirect.target)} failed: {state.redirect.error.message}
        </p>
      )}
      <p className={styles.detail}>
        Payment and billing details are handled on the payment provider&apos;s own pages. The
        academy never asks for, sees or stores card details.
      </p>
    </section>
  )
}
