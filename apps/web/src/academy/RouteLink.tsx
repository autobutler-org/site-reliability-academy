import type { ReactNode } from 'react'
import { useHref, useLinkClickHandler } from 'react-router'

import { Link, type LinkAppearance, type LinkSize } from '../ui'

export type RouteLinkProps = {
  readonly to: string
  readonly appearance?: LinkAppearance
  readonly size?: LinkSize
  readonly rel?: string
  readonly children: ReactNode
}

export function RouteLink({ to, appearance, size, rel, children }: RouteLinkProps) {
  const href = useHref(to)
  const onClick = useLinkClickHandler(to)

  return (
    <Link href={href} appearance={appearance} size={size} rel={rel} onClick={onClick}>
      {children}
    </Link>
  )
}
