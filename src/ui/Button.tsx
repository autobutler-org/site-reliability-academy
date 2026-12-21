import type { ComponentPropsWithoutRef } from 'react'

import styles from './Button.module.css'
import { classes } from './classes'

export type ButtonVariant = 'primary' | 'secondary' | 'danger'
export type ButtonSize = 'medium' | 'small'

export type ButtonProps = Omit<ComponentPropsWithoutRef<'button'>, 'className' | 'style'> & {
  readonly variant?: ButtonVariant
  readonly size?: ButtonSize
}

export function Button({
  variant = 'primary',
  size = 'medium',
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={classes(
        styles.button,
        variant !== 'primary' && styles[variant],
        size === 'small' && styles.small
      )}
    />
  )
}
