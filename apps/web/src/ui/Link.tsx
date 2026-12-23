import type { ComponentPropsWithoutRef } from 'react'

import styles from './Link.module.css'

export type LinkAppearance = 'text' | 'primary' | 'secondary'

export type LinkProps = Omit<
  ComponentPropsWithoutRef<'a'>,
  'className' | 'style' | 'target' | 'rel'
> & {
  readonly href: string
  readonly appearance?: LinkAppearance
  readonly external?: boolean
}

const APPEARANCE_CLASS: Readonly<Record<LinkAppearance, string>> = {
  text: styles.link,
  primary: styles.primary,
  secondary: styles.secondary,
}

export function Link({ appearance = 'text', external = false, children, ...rest }: LinkProps) {
  return (
    <a
      {...rest}
      className={APPEARANCE_CLASS[appearance]}
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
    >
      {children}
      {external && <span className={styles.hidden}> (opens in a new tab)</span>}
    </a>
  )
}
