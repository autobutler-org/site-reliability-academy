import { z } from 'zod'

import {
  AttemptIdSchema,
  ExerciseIdSchema,
  LearnerIdSchema,
  SeedSchema,
  type AttemptId,
  type ExerciseId,
  type LearnerId,
  type Seed,
} from './contract/ids'
import { parseWith } from './parse'

export {
  AttemptIdSchema,
  ExerciseIdSchema,
  LearnerIdSchema,
  SeedSchema,
  type AttemptId,
  type ExerciseId,
  type LearnerId,
  type Seed,
}

export const parseLearnerId = parseWith(LearnerIdSchema)
export const parseExerciseId = parseWith(ExerciseIdSchema)
export const parseAttemptId = parseWith(AttemptIdSchema)
export const parseSeed = parseWith(SeedSchema)

export const ActIdSchema = z.string().min(1).brand<'ActId'>()
export type ActId = z.infer<typeof ActIdSchema>
export const parseActId = parseWith(ActIdSchema)

export const ModuleIdSchema = z.string().min(1).brand<'ModuleId'>()
export type ModuleId = z.infer<typeof ModuleIdSchema>
export const parseModuleId = parseWith(ModuleIdSchema)

export const LectureIdSchema = z.string().min(1).brand<'LectureId'>()
export type LectureId = z.infer<typeof LectureIdSchema>
export const parseLectureId = parseWith(LectureIdSchema)
