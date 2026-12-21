import type { ReactNode } from 'react'
import { useHref, useLinkClickHandler } from 'react-router'

import { Link, type LinkAppearance } from '../ui'

export type RouteLinkProps = {
  readonly to: string
  readonly appearance?: LinkAppearance
  readonly children: ReactNode
}

export function RouteLink({ to, appearance, children }: RouteLinkProps) {
  const href = useHref(to)
  const onClick = useLinkClickHandler(to)

  return (
    <Link href={href} appearance={appearance} onClick={onClick}>
      {children}
    </Link>
  )
}
