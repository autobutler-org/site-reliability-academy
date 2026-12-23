import type { ComponentPropsWithoutRef } from 'react'

import { classes } from './classes'
import styles from './Link.module.css'

export type LinkAppearance = 'text' | 'primary' | 'secondary'
export type LinkSize = 'medium' | 'small'

export type LinkProps = Omit<ComponentPropsWithoutRef<'a'>, 'className' | 'style' | 'target'> & {
  readonly href: string
  readonly appearance?: LinkAppearance
  readonly size?: LinkSize
  readonly external?: boolean
}

const APPEARANCE_CLASS: Readonly<Record<LinkAppearance, string>> = {
  text: styles.link,
  primary: styles.primary,
  secondary: styles.secondary,
}

export function Link({
  appearance = 'text',
  size = 'medium',
  external = false,
  rel,
  children,
  ...rest
}: LinkProps) {
  const resolvedRel = external ? classes(rel, 'noreferrer') : rel

  return (
    <a
      {...rest}
      className={classes(
        APPEARANCE_CLASS[appearance],
        appearance !== 'text' && size === 'small' && styles.small
      )}
      target={external ? '_blank' : undefined}
      rel={resolvedRel || undefined}
    >
      {children}
      {external && <span className={styles.hidden}> (opens in a new tab)</span>}
    </a>
  )
}
