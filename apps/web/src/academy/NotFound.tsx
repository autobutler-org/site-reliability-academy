import { Heading } from '../ui'
import styles from './NotFound.module.css'
import { RouteLink } from './RouteLink'

export function NotFound() {
  return (
    <article className={styles.page}>
      <Heading level={1}>Page not found</Heading>
      <p className={styles.message}>
        That page doesn't exist, or it moved. The{' '}
        <RouteLink to="/course/practitioner">course map</RouteLink> has everything.
      </p>
    </article>
  )
}
