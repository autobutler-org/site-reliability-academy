import { z } from 'zod'

import { LearnerSchema } from './me'
import { HttpsUrlSchema } from './url'

export const GitHubIdentitySchema = z
  .object({
    id: z.int().positive(),
    login: z.string().min(1),
    avatarUrl: HttpsUrlSchema,
  })
  .readonly()
export type GitHubIdentity = z.infer<typeof GitHubIdentitySchema>

export const ForkNotConnectedSchema = z.object({ status: z.literal('not_connected') }).readonly()

export const ForkConnectedSchema = z
  .object({
    status: z.literal('connected'),
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
    lastSyncedAt: z.number(),
  })
  .readonly()

export const ForkConnectionSchema = z.discriminatedUnion('status', [
  ForkNotConnectedSchema,
  ForkConnectedSchema,
])
export type ForkConnection = z.infer<typeof ForkConnectionSchema>

export const CsrfTokenSchema = z
  .object({
    token: z.string().min(1),
    headerName: z.string().min(1),
    expiresAt: z.number(),
  })
  .readonly()
export type CsrfToken = z.infer<typeof CsrfTokenSchema>

export const SessionSchema = z
  .object({
    learner: LearnerSchema,
    github: GitHubIdentitySchema,
    fork: ForkConnectionSchema,
    csrf: CsrfTokenSchema,
    expiresAt: z.number(),
  })
  .readonly()
export type Session = z.infer<typeof SessionSchema>

export const LogoutRequestSchema = z.strictObject({}).readonly()
export type LogoutRequest = z.infer<typeof LogoutRequestSchema>

export const LogoutResponseSchema = z
  .object({
    sessionsEnded: z.int().positive(),
  })
  .readonly()
export type LogoutResponse = z.infer<typeof LogoutResponseSchema>

export const DeleteAccountRequestSchema = z
  .strictObject({
    confirmLogin: z.string().min(1),
  })
  .readonly()
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequestSchema>

export const DeleteAccountResponseSchema = z
  .object({
    deletedAt: z.number(),
  })
  .readonly()
export type DeleteAccountResponse = z.infer<typeof DeleteAccountResponseSchema>
