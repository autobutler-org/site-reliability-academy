import type { ReactNode } from 'react'

import styles from './Badge.module.css'
import { classes } from './classes'

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'danger'

export type BadgeProps = {
  readonly tone?: BadgeTone
  readonly children: ReactNode
}

export function Badge({ tone = 'neutral', children }: BadgeProps) {
  return (
    <span className={classes(styles.badge, tone !== 'neutral' && styles[tone])}>{children}</span>
  )
}
