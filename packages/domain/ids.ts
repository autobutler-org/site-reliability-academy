import { z } from 'zod'

import {
  AlertIdSchema,
  AttemptIdSchema,
  ExerciseIdSchema,
  LearnerIdSchema,
  MessageIdSchema,
  SeedSchema,
  StakeholderIdSchema,
  type AlertId,
  type AttemptId,
  type ExerciseId,
  type LearnerId,
  type MessageId,
  type Seed,
  type StakeholderId,
} from './contract/ids'
import { parseWith } from './parse'

export {
  AlertIdSchema,
  AttemptIdSchema,
  ExerciseIdSchema,
  LearnerIdSchema,
  MessageIdSchema,
  SeedSchema,
  StakeholderIdSchema,
  type AlertId,
  type AttemptId,
  type ExerciseId,
  type LearnerId,
  type MessageId,
  type Seed,
  type StakeholderId,
}

export const parseLearnerId = parseWith(LearnerIdSchema)
export const parseExerciseId = parseWith(ExerciseIdSchema)
export const parseAttemptId = parseWith(AttemptIdSchema)
export const parseAlertId = parseWith(AlertIdSchema)
export const parseMessageId = parseWith(MessageIdSchema)
export const parseStakeholderId = parseWith(StakeholderIdSchema)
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
