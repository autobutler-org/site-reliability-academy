import { Link, NavLink } from 'react-router'

import { assertNever } from '@sra/domain/exhaustive'

import { useSignInUrl } from '../api'
import { useProgress } from '../progress/react'
import { useAppState, type SessionState } from '../state'
import { Link as PlainLink } from '../ui'
import styles from './Header.module.css'
import { continueHref } from './links'
import { RouteLink } from './RouteLink'

function AccountEntry({
  session,
  signInUrl,
}: {
  readonly session: SessionState
  readonly signInUrl: string | undefined
}) {
  switch (session.status) {
    case 'signed_in':
      return (
        <li>
          <NavLink to="/account" className={styles.navLink}>
            @{session.github.login}
          </NavLink>
        </li>
      )
    case 'anonymous':
      return signInUrl === undefined ? null : (
        <li>
          <PlainLink href={signInUrl}>Sign in with GitHub</PlainLink>
        </li>
      )
    case 'error':
      return (
        <li>
          <NavLink to="/account" className={styles.navLink}>
            Account
          </NavLink>
        </li>
      )
    case 'loading':
      return null
    default:
      return assertNever(session)
  }
}

export function Header() {
  const session = useAppState().session
  const signInUrl = useSignInUrl()
  const progress = useProgress()
  const resume = continueHref(progress)

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/" className={styles.siteName}>
          Site Reliability Academy
        </Link>
        <nav aria-label="Site">
          <ul className={styles.navList}>
            <li>
              <NavLink to="/course/practitioner" className={styles.navLink}>
                Practitioner
              </NavLink>
            </li>
            <li>
              <NavLink to="/course/everyone" className={styles.navLink}>
                Reliability for Everyone
              </NavLink>
            </li>
            <li>
              <NavLink to="/acts" className={styles.navLink}>
                Acts
              </NavLink>
            </li>
            <li>
              <NavLink to="/progress" className={styles.navLink}>
                Your progress
              </NavLink>
            </li>
            <li>
              <NavLink to="/portfolio" className={styles.navLink}>
                Portfolio
              </NavLink>
            </li>
            <AccountEntry session={session} signInUrl={signInUrl} />
            {resume && (
              <li>
                <RouteLink to={resume} appearance="primary" size="small">
                  Continue
                </RouteLink>
              </li>
            )}
          </ul>
        </nav>
      </div>
    </header>
  )
}
