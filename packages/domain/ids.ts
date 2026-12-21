import { z } from 'zod'

import { parseWith } from './parse'

export const LearnerIdSchema = z.string().min(1).brand<'LearnerId'>()
export type LearnerId = z.infer<typeof LearnerIdSchema>
export const parseLearnerId = parseWith(LearnerIdSchema)

export const ExerciseIdSchema = z.string().min(1).brand<'ExerciseId'>()
export type ExerciseId = z.infer<typeof ExerciseIdSchema>
export const parseExerciseId = parseWith(ExerciseIdSchema)

export const AttemptIdSchema = z.string().min(1).brand<'AttemptId'>()
export type AttemptId = z.infer<typeof AttemptIdSchema>
export const parseAttemptId = parseWith(AttemptIdSchema)

export const SeedSchema = z.uint32().brand<'Seed'>()
export type Seed = z.infer<typeof SeedSchema>
export const parseSeed = parseWith(SeedSchema)
