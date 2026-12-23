import type { ComponentPropsWithoutRef } from 'react'

import { classes } from './classes'
import styles from './Heading.module.css'

export type HeadingLevel = 1 | 2 | 3 | 4
export type HeadingSize = 'xl' | 'lg' | 'md' | 'sm'

export type HeadingProps = Omit<ComponentPropsWithoutRef<'h1'>, 'className' | 'style'> & {
  readonly level: HeadingLevel
  readonly size?: HeadingSize
}

const TAGS = { 1: 'h1', 2: 'h2', 3: 'h3', 4: 'h4' } as const

const DEFAULT_SIZES: Readonly<Record<HeadingLevel, HeadingSize>> = {
  1: 'xl',
  2: 'lg',
  3: 'md',
  4: 'sm',
}

export function Heading({ level, size = DEFAULT_SIZES[level], ...rest }: HeadingProps) {
  const Tag = TAGS[level]
  return <Tag {...rest} className={classes(styles.heading, styles[size])} />
}
