import { AI_POLICY, type PolicyNotice as Notice } from '../course/policy'
import { Heading } from '../ui'
import styles from './PolicyNotice.module.css'

/** The AI policy, in one of its variants (#45). `level` keeps the page's heading order. */
export function PolicyNotice({ notice, level }: { notice: Notice; level: 2 | 3 }) {
  const { title, paragraphs } = AI_POLICY[notice]
  return (
    <aside className={styles.policy} aria-label={title}>
      <Heading level={level} size="sm">
        {title}
      </Heading>
      {paragraphs.map((paragraph) => (
        <p key={paragraph} className={styles.paragraph}>
          {paragraph}
        </p>
      ))}
    </aside>
  )
}
