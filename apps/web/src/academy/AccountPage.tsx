import { useState } from 'react'

import type { ApiError } from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'

import { useSignInUrl } from '../api'
import {
  useAppDispatch,
  useAppState,
  type AccountAction,
  type AppDispatch,
  type SessionState,
} from '../state'
import { Button, Card, Dialog, Field, Heading, Link } from '../ui'
import styles from './AccountPage.module.css'
import { BillingPanel } from './BillingPanel'
import { RepoSetupCard } from './RepoSetupCard'

type SignedInSession = Extract<SessionState, { readonly status: 'signed_in' }>

const ACTION_LABELS: Readonly<Record<AccountAction, string>> = {
  sign_out: 'Signing out',
  sign_out_all: 'Signing out of all devices',
  delete_account: 'Deleting your account',
}

function ActionError({
  action,
  error,
}: {
  readonly action: AccountAction
  readonly error: ApiError
}) {
  return (
    <p role="alert" className={styles.error}>
      {ACTION_LABELS[action]} failed: {error.message}
    </p>
  )
}

function DeleteAccountDialog({
  session,
  open,
  onClose,
  dispatch,
}: {
  readonly session: SignedInSession
  readonly open: boolean
  readonly onClose: () => void
  readonly dispatch: AppDispatch
}) {
  const [typed, setTyped] = useState('')
  const { login } = session.github
  const pending = session.action.status === 'pending'
  const close = () => {
    setTyped('')
    onClose()
  }

  return (
    <Dialog open={open} onClose={close} title="Delete account and data">
      <form
        className={styles.dialogBody}
        onSubmit={(event) => {
          event.preventDefault()
          dispatch({ type: 'account_delete_requested', confirmLogin: typed })
        }}
      >
        <p className={styles.paragraph}>
          This deletes your academy account and everything it holds on the server: your grades,
          attempts and repository connection. It cannot be undone. Lesson progress and the game save
          kept in this browser stay where they are.
        </p>
        <Field
          label={`Type ${login} to confirm`}
          value={typed}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => setTyped(event.target.value)}
        />
        {session.action.status === 'failed' && session.action.action === 'delete_account' && (
          <ActionError action={session.action.action} error={session.action.error} />
        )}
        <div className={styles.actions}>
          <Button type="submit" variant="danger" disabled={pending || typed !== login}>
            Delete my account and data
          </Button>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function SignedIn({ session }: { readonly session: SignedInSession }) {
  const dispatch = useAppDispatch()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const pending = session.action.status === 'pending'

  return (
    <>
      <Card as="section" aria-labelledby="account-identity">
        <Heading level={2} id="account-identity">
          GitHub identity
        </Heading>
        <div className={styles.identity}>
          <img
            src={session.github.avatarUrl}
            alt=""
            width={48}
            height={48}
            className={styles.avatar}
          />
          <div>
            <p className={styles.paragraph}>{session.learner.displayName}</p>
            <p className={styles.handle}>@{session.github.login}</p>
          </div>
        </div>
      </Card>

      <RepoSetupCard />

      <section aria-labelledby="account-sessions" className={styles.section}>
        <Heading level={2} id="account-sessions">
          Sessions
        </Heading>
        <p className={styles.paragraph}>
          Signing out also clears the attempts and grades this browser cached for your account.
          Lesson progress and the game save kept in this browser stay where they are.
        </p>
        <div className={styles.actions}>
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => dispatch({ type: 'sign_out_requested', scope: 'this_device' })}
          >
            Sign out
          </Button>
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => dispatch({ type: 'sign_out_requested', scope: 'all_devices' })}
          >
            Sign out of all devices
          </Button>
        </div>
        {session.action.status === 'pending' && (
          <p role="status" className={styles.paragraph}>
            {ACTION_LABELS[session.action.action]}…
          </p>
        )}
        {session.action.status === 'failed' && session.action.action !== 'delete_account' && (
          <ActionError action={session.action.action} error={session.action.error} />
        )}
      </section>

      <BillingPanel />

      <section aria-labelledby="account-delete" className={styles.section}>
        <Heading level={2} id="account-delete">
          Delete account
        </Heading>
        <div className={styles.actions}>
          <Button variant="danger" disabled={pending} onClick={() => setConfirmingDelete(true)}>
            Delete account and data
          </Button>
        </div>
        <DeleteAccountDialog
          session={session}
          open={confirmingDelete}
          dispatch={dispatch}
          onClose={() => {
            setConfirmingDelete(false)
            dispatch({ type: 'account_action_error_dismissed' })
          }}
        />
      </section>
    </>
  )
}

function SessionSection({ session }: { readonly session: SessionState }) {
  const dispatch = useAppDispatch()
  const signInUrl = useSignInUrl()

  switch (session.status) {
    case 'signed_in':
      return <SignedIn session={session} />
    case 'loading':
      return (
        <p role="status" className={styles.paragraph}>
          Checking whether you are signed in…
        </p>
      )
    case 'error':
      return (
        <div className={styles.section}>
          <p role="alert" className={styles.error}>
            Your account could not be loaded: {session.error.message}
          </p>
          <div className={styles.actions}>
            <Button onClick={() => dispatch({ type: 'session_requested' })}>Try again</Button>
          </div>
        </div>
      )
    case 'anonymous':
      return signInUrl === undefined ? (
        <p className={styles.paragraph}>
          This copy of the academy has no accounts. Everything here works without one, and your
          progress stays in this browser.
        </p>
      ) : (
        <div className={styles.section}>
          <p className={styles.paragraph}>
            You are not signed in. Everything you can read and play today works without an account,
            and your progress stays in this browser.
          </p>
          <div className={styles.actions}>
            <Link href={signInUrl} appearance="primary">
              Sign in with GitHub
            </Link>
          </div>
        </div>
      )
    default:
      return assertNever(session)
  }
}

/** `#/account`: the GitHub identity, signing out and deleting the account (#182). */
export function AccountPage() {
  const { session } = useAppState()

  return (
    <article className={styles.page}>
      <Heading level={1}>Account</Heading>
      <SessionSection session={session} />
      <p className={styles.notice}>
        The academy never stores cloud credentials, kubeconfigs or AI keys. Signing in uses GitHub
        alone, and the academy keeps no GitHub token in this browser.
      </p>
    </article>
  )
}
