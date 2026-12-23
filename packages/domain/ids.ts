import { z } from 'zod'

import {
  ActIdSchema,
  AlertIdSchema,
  AttemptIdSchema,
  ExerciseIdSchema,
  LearnerIdSchema,
  LectureIdSchema,
  MessageIdSchema,
  SeedSchema,
  StakeholderIdSchema,
  type ActId,
  type AlertId,
  type AttemptId,
  type ExerciseId,
  type LearnerId,
  type LectureId,
  type MessageId,
  type Seed,
  type StakeholderId,
} from './contract/ids'
import { parseWith } from './parse'

export {
  ActIdSchema,
  AlertIdSchema,
  AttemptIdSchema,
  ExerciseIdSchema,
  LearnerIdSchema,
  LectureIdSchema,
  MessageIdSchema,
  SeedSchema,
  StakeholderIdSchema,
  type ActId,
  type AlertId,
  type AttemptId,
  type ExerciseId,
  type LearnerId,
  type LectureId,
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

export const parseActId = parseWith(ActIdSchema)

export const ModuleIdSchema = z.string().min(1).brand<'ModuleId'>()
export type ModuleId = z.infer<typeof ModuleIdSchema>
export const parseModuleId = parseWith(ModuleIdSchema)

export const parseLectureId = parseWith(LectureIdSchema)
