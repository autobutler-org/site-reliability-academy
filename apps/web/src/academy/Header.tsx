import { Link, NavLink } from 'react-router'

import { useProgress } from '../progress/react'
import styles from './Header.module.css'
import { continueHref } from './links'
import { RouteLink } from './RouteLink'

export function Header() {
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
