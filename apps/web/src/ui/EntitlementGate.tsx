import type { ReactNode } from 'react'

import { canAccess, type Capability, type Entitlement } from '@sra/domain/entitlements'

export type EntitlementGateProps = {
  readonly entitlements: readonly Entitlement[]
  readonly capability: Capability
  readonly now: number
  readonly fallback?: ReactNode
  readonly children: ReactNode
}

export function EntitlementGate({
  entitlements,
  capability,
  now,
  fallback = null,
  children,
}: EntitlementGateProps) {
  return <>{canAccess(entitlements, capability, now) ? children : fallback}</>
}
