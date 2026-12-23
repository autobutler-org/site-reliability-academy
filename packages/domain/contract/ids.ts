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
