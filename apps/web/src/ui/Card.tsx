import type { HTMLAttributes } from 'react'

import styles from './Card.module.css'

export type CardElement = 'div' | 'section' | 'article' | 'li'

export type CardProps = Omit<HTMLAttributes<HTMLElement>, 'className' | 'style'> & {
  readonly as?: CardElement
}

export function Card({ as: Tag = 'div', ...rest }: CardProps) {
  return <Tag {...rest} className={styles.card} />
}
