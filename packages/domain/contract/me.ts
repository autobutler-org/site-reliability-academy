import { z } from 'zod'

import { OutcomeSchema } from './attempt'
import { ExerciseIdSchema, LearnerIdSchema, SeedSchema } from './ids'

export const GradeSchema = z
  .object({
    exerciseId: ExerciseIdSchema,
    outcome: OutcomeSchema,
  })
  .readonly()
export type Grade = z.infer<typeof GradeSchema>

export const LearnerSchema = z
  .object({
    id: LearnerIdSchema,
    displayName: z.string().min(1),
    seed: SeedSchema,
  })
  .readonly()
export type Learner = z.infer<typeof LearnerSchema>

export const MeResponseSchema = z
  .object({
    learner: LearnerSchema,
    grades: z.array(GradeSchema).readonly(),
  })
  .readonly()
export type MeResponse = z.infer<typeof MeResponseSchema>
