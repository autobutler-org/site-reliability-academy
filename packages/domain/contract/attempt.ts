import { z } from 'zod'

import { AlertSchema } from './alert'
import { AttemptIdSchema, CommitShaSchema, ExerciseIdSchema } from './ids'
import { MessageSchema } from './room'

export const OutcomeSchema = z.enum(['passed', 'failed'])
export type Outcome = z.infer<typeof OutcomeSchema>

export const PressureSchema = z.enum(['practice', 'module_final', 'act_final'])
export type Pressure = z.infer<typeof PressureSchema>

export const RestartPolicySchema = z.discriminatedUnion('pressure', [
  z.object({ pressure: z.literal('practice') }).readonly(),
  z.object({ pressure: z.literal('module_final') }).readonly(),
  z
    .object({
      pressure: z.literal('act_final'),
      restartLimit: z.int().nonnegative(),
    })
    .readonly(),
])
export type RestartPolicy = z.infer<typeof RestartPolicySchema>

const assignedFields = {
  exerciseId: ExerciseIdSchema,
  policy: RestartPolicySchema,
  variant: z.string().min(1),
  restarts: z.int().nonnegative(),
}

const begunFields = {
  ...assignedFields,
  startedAt: z.number(),
  alerts: z.array(AlertSchema).readonly(),
  messages: z.array(MessageSchema).readonly(),
}

export const NotStartedAttemptStateSchema = z
  .object({
    ...assignedFields,
    status: z.literal('not_started'),
  })
  .readonly()

export const RunningAttemptStateSchema = z
  .object({
    ...begunFields,
    status: z.literal('running'),
  })
  .readonly()

export const SubmittedAttemptStateSchema = z
  .object({
    ...begunFields,
    status: z.literal('submitted'),
    submittedAt: z.number(),
  })
  .readonly()

export const GradedAttemptStateSchema = z
  .object({
    ...begunFields,
    status: z.literal('graded'),
    submittedAt: z.number(),
    gradedAt: z.number(),
    outcome: OutcomeSchema,
  })
  .readonly()

export const AbandonedAttemptStateSchema = z
  .object({
    ...begunFields,
    status: z.literal('abandoned'),
    abandonedAt: z.number(),
    replacementVariant: z.string().min(1),
  })
  .readonly()

export const AttemptStateSchema = z.discriminatedUnion('status', [
  NotStartedAttemptStateSchema,
  RunningAttemptStateSchema,
  SubmittedAttemptStateSchema,
  GradedAttemptStateSchema,
  AbandonedAttemptStateSchema,
])
export type AttemptState = z.infer<typeof AttemptStateSchema>

export const AttemptSchema = z
  .object({
    id: AttemptIdSchema,
    state: AttemptStateSchema,
  })
  .readonly()
export type Attempt = z.infer<typeof AttemptSchema>

export const VariantChoiceSchema = z.enum(['same', 'new'])
export type VariantChoice = z.infer<typeof VariantChoiceSchema>

export const ClockModeSchema = z.enum(['timed', 'untimed'])
export type ClockMode = z.infer<typeof ClockModeSchema>

export const StartAttemptRequestSchema = z
  .object({
    mode: z.enum(['start', 'restart']),
    variantChoice: VariantChoiceSchema.optional(),
    clockMode: ClockModeSchema.optional(),
  })
  .readonly()
export type StartAttemptRequest = z.infer<typeof StartAttemptRequestSchema>

export const SubmitAttemptRequestSchema = z
  .object({
    note: z.string(),
    commitSha: CommitShaSchema.optional(),
  })
  .readonly()
export type SubmitAttemptRequest = z.infer<typeof SubmitAttemptRequestSchema>
