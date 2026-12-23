import { z } from 'zod'

import { HttpsUrlSchema } from './url'

export const CapabilitySchema = z.string().min(1)
export type Capability = z.infer<typeof CapabilitySchema>

export const EntitlementSchema = z
  .object({
    capability: CapabilitySchema,
    grantedAt: z.number(),
    expiresAt: z.number().optional(),
  })
  .readonly()
export type Entitlement = z.infer<typeof EntitlementSchema>

export const EntitlementListResponseSchema = z
  .object({
    entitlements: z.array(EntitlementSchema).readonly(),
  })
  .readonly()
export type EntitlementListResponse = z.infer<typeof EntitlementListResponseSchema>

export const CheckoutSessionRequestSchema = z
  .strictObject({
    capability: CapabilitySchema,
  })
  .readonly()
export type CheckoutSessionRequest = z.infer<typeof CheckoutSessionRequestSchema>

export const CheckoutSessionResponseSchema = z
  .strictObject({
    url: HttpsUrlSchema,
  })
  .readonly()
export type CheckoutSessionResponse = z.infer<typeof CheckoutSessionResponseSchema>

export const BillingPortalResponseSchema = z
  .strictObject({
    url: HttpsUrlSchema,
  })
  .readonly()
export type BillingPortalResponse = z.infer<typeof BillingPortalResponseSchema>
