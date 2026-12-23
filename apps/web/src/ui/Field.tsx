import { useId, type ComponentPropsWithoutRef, type ReactNode } from 'react'

import { classes } from './classes'
import styles from './Field.module.css'

export type FieldProps = Omit<
  ComponentPropsWithoutRef<'input'>,
  'className' | 'style' | 'id' | 'aria-describedby' | 'aria-invalid'
> & {
  readonly label: ReactNode
  readonly hint?: ReactNode
  readonly error?: ReactNode
}

export function Field({ label, hint, error, ...rest }: FieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = classes(hint !== undefined && hintId, error !== undefined && errorId)

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {hint !== undefined && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
      <input
        {...rest}
        id={id}
        className={styles.input}
        aria-describedby={describedBy || undefined}
        aria-invalid={error !== undefined || undefined}
      />
      {error !== undefined && (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      )}
    </div>
  )
}
