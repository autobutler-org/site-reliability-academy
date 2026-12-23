import { z } from 'zod'

import { AttemptIdSchema } from './ids'

export const RunnerTokenResponseSchema = z
  .object({
    token: z.string().min(1),
    attemptId: AttemptIdSchema,
    expiresAt: z.number(),
  })
  .readonly()
export type RunnerTokenResponse = z.infer<typeof RunnerTokenResponseSchema>

export const SymptomStateSchema = z.enum(['present', 'absent', 'unknown'])
export type SymptomState = z.infer<typeof SymptomStateSchema>

export const SymptomSchema = z
  .strictObject({
    id: z
      .string()
      .max(64)
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    state: SymptomStateSchema,
  })
  .readonly()
export type Symptom = z.infer<typeof SymptomSchema>

export const RunnerReportRequestSchema = z
  .strictObject({
    observedAt: z.number(),
    symptoms: z.array(SymptomSchema).max(64).readonly(),
  })
  .readonly()
export type RunnerReportRequest = z.infer<typeof RunnerReportRequestSchema>

export const RunnerReportResponseSchema = z
  .object({
    accepted: z.int().nonnegative(),
  })
  .readonly()
export type RunnerReportResponse = z.infer<typeof RunnerReportResponseSchema>
