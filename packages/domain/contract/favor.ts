import { z } from 'zod'

import { AttemptIdSchema, FavorIdSchema, StakeholderIdSchema } from './ids'

export const FavorOutcomeSchema = z.enum(['ignored', 'declined_well', 'helped', 'taught'])
export type FavorOutcome = z.infer<typeof FavorOutcomeSchema>

export const FavorRecordSchema = z
  .object({
    id: FavorIdSchema,
    attemptId: AttemptIdSchema,
    coworkerId: StakeholderIdSchema,
    ask: z.string().min(1),
    outcome: FavorOutcomeSchema,
    recordedAt: z.number(),
  })
  .readonly()
export type FavorRecord = z.infer<typeof FavorRecordSchema>

export const FavorListResponseSchema = z
  .object({
    favors: z.array(FavorRecordSchema).readonly(),
  })
  .readonly()
export type FavorListResponse = z.infer<typeof FavorListResponseSchema>
