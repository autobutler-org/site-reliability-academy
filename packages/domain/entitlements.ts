import {
  CapabilitySchema,
  EntitlementSchema,
  type Capability,
  type Entitlement,
} from './contract/entitlement'
import { parseWith } from './parse'

export { CapabilitySchema, EntitlementSchema, type Capability, type Entitlement }

export const parseEntitlement = parseWith(EntitlementSchema)

export const isActive = (entitlement: Entitlement, now: number): boolean =>
  entitlement.grantedAt <= now &&
  (entitlement.expiresAt === undefined || now < entitlement.expiresAt)

export const canAccess = (
  entitlements: readonly Entitlement[],
  capability: Capability,
  now: number
): boolean =>
  entitlements.some(
    (entitlement) => entitlement.capability === capability && isActive(entitlement, now)
  )
