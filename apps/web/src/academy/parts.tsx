import type { ReadingItem, Tier } from '../course'
import { statusLabel, type LessonStatus } from '../progress/progress'
import { Badge, type BadgeTone } from '../ui'
import { classes } from '../ui/classes'
import { TIER_LABELS } from './links'
import styles from './parts.module.css'

const STATUS_ICONS: Readonly<Record<LessonStatus, string>> = {
  'not-started': '○',
  'in-progress': '◐',
  'placed-out': '◇',
  complete: '●',
}

const STATUS_CLASS: Readonly<Partial<Record<LessonStatus, string>>> = {
  complete: styles.complete,
  'in-progress': styles.inProgress,
}

const TIER_TONES: Readonly<Record<Tier, BadgeTone>> = {
  browser: 'accent',
  local: 'success',
  cloud: 'neutral',
}

/** A progress mark with a text label for screen readers (the icon alone is decorative). */
export function StatusMark({ status }: { status: LessonStatus }) {
  return (
    <span className={classes(styles.status, STATUS_CLASS[status])} title={statusLabel(status)}>
      <span aria-hidden="true">{STATUS_ICONS[status]}</span>
      <span className={styles.visuallyHidden}>{statusLabel(status)}</span>
    </span>
  )
}

export function TierBadges({ tiers }: { tiers: readonly Tier[] }) {
  return (
    <span className={styles.tiers}>
      {tiers.map((tier) => (
        <Badge key={tier} tone={TIER_TONES[tier]}>
          {TIER_LABELS[tier]}
        </Badge>
      ))}
    </span>
  )
}

export function ReadingList({ items }: { items: readonly ReadingItem[] }) {
  return (
    <ul className={styles.readingList}>
      {items.map((item) => (
        <li key={item.href}>
          <a className={styles.readingLink} href={item.href} target="_blank" rel="noreferrer">
            {item.title}
          </a>
          {item.note && <> — {item.note}</>}
        </li>
      ))}
    </ul>
  )
}
