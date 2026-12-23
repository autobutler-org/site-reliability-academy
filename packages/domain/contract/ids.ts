import { z } from 'zod'

export const LearnerIdSchema = z.string().min(1).brand<'LearnerId'>()
export type LearnerId = z.infer<typeof LearnerIdSchema>

export const ExerciseIdSchema = z.string().min(1).brand<'ExerciseId'>()
export type ExerciseId = z.infer<typeof ExerciseIdSchema>

export const AttemptIdSchema = z.string().min(1).brand<'AttemptId'>()
export type AttemptId = z.infer<typeof AttemptIdSchema>

export const AlertIdSchema = z.string().min(1).brand<'AlertId'>()
export type AlertId = z.infer<typeof AlertIdSchema>

export const MessageIdSchema = z.string().min(1).brand<'MessageId'>()
export type MessageId = z.infer<typeof MessageIdSchema>

export const StakeholderIdSchema = z.string().min(1).brand<'StakeholderId'>()
export type StakeholderId = z.infer<typeof StakeholderIdSchema>

export const VariantIdSchema = z.string().min(1).brand<'VariantId'>()
export type VariantId = z.infer<typeof VariantIdSchema>

export const SeedSchema = z.uint32().brand<'Seed'>()
export type Seed = z.infer<typeof SeedSchema>

export const ActIdSchema = z.string().min(1).brand<'ActId'>()
export type ActId = z.infer<typeof ActIdSchema>

export const LectureIdSchema = z.string().min(1).brand<'LectureId'>()
export type LectureId = z.infer<typeof LectureIdSchema>

export const FavorIdSchema = z.string().min(1).brand<'FavorId'>()
export type FavorId = z.infer<typeof FavorIdSchema>

export const CommitShaSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/)
export type CommitSha = z.infer<typeof CommitShaSchema>
