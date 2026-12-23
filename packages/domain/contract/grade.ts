import { z } from 'zod'

import { OutcomeSchema } from './attempt'
import {
  ActIdSchema,
  AttemptIdSchema,
  CommitShaSchema,
  ExerciseIdSchema,
  LectureIdSchema,
} from './ids'
import { ErrorBudgetScoreSchema } from './scenario'

export const GradeComponentSchema = z.enum([
  'lecture_quiz',
  'exercise',
  'outage',
  'postmortem',
  'prevention',
])
export type GradeComponent = z.infer<typeof GradeComponentSchema>

export const GradedBySchema = z.enum(['api', 'human'])
export type GradedBy = z.infer<typeof GradedBySchema>

const gradeRecordFields = {
  outcome: OutcomeSchema,
  commitSha: CommitShaSchema.optional(),
  errorBudget: ErrorBudgetScoreSchema.optional(),
  gradedBy: GradedBySchema,
  gradedAt: z.number(),
}

export const LectureQuizGradeRecordSchema = z
  .object({
    ...gradeRecordFields,
    component: z.literal('lecture_quiz'),
    lectureId: LectureIdSchema,
  })
  .readonly()

export const ExerciseGradeRecordSchema = z
  .object({
    ...gradeRecordFields,
    component: GradeComponentSchema.exclude(['lecture_quiz']),
    exerciseId: ExerciseIdSchema,
  })
  .readonly()

export const GradeRecordSchema = z.discriminatedUnion('component', [
  LectureQuizGradeRecordSchema,
  ExerciseGradeRecordSchema,
])
export type GradeRecord = z.infer<typeof GradeRecordSchema>

export const GradeRecordListResponseSchema = z
  .object({
    grades: z.array(GradeRecordSchema).readonly(),
  })
  .readonly()
export type GradeRecordListResponse = z.infer<typeof GradeRecordListResponseSchema>

const QuizSlugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)

export const LectureQuizChoiceSchema = z
  .object({
    questionId: QuizSlugSchema,
    selectedOptionId: QuizSlugSchema,
  })
  .readonly()
export type LectureQuizChoice = z.infer<typeof LectureQuizChoiceSchema>

export const SubmitLectureQuizRequestSchema = z
  .object({
    answers: z.array(LectureQuizChoiceSchema).min(1).readonly(),
  })
  .readonly()
export type SubmitLectureQuizRequest = z.infer<typeof SubmitLectureQuizRequestSchema>

export const LectureQuizQuestionResultSchema = z
  .object({
    questionId: QuizSlugSchema,
    selectedOptionId: QuizSlugSchema,
    correct: z.boolean(),
    explanation: z.string().min(1),
  })
  .readonly()
export type LectureQuizQuestionResult = z.infer<typeof LectureQuizQuestionResultSchema>

export const LectureQuizResultSchema = z
  .object({
    lectureId: LectureIdSchema,
    gradedAt: z.number(),
    outcome: OutcomeSchema,
    correctCount: z.int().nonnegative(),
    totalCount: z.int().positive(),
    results: z.array(LectureQuizQuestionResultSchema).min(1).readonly(),
  })
  .readonly()
export type LectureQuizResult = z.infer<typeof LectureQuizResultSchema>

export const PostmortemTimelineEntrySchema = z
  .object({
    at: z.number(),
    description: z.string(),
  })
  .readonly()
export type PostmortemTimelineEntry = z.infer<typeof PostmortemTimelineEntrySchema>

export const PostmortemActionItemSchema = z
  .object({
    description: z.string(),
  })
  .readonly()
export type PostmortemActionItem = z.infer<typeof PostmortemActionItemSchema>

export const PostmortemSubmissionSchema = z
  .object({
    summary: z.string(),
    impact: z.string(),
    timeline: z.array(PostmortemTimelineEntrySchema).readonly(),
    contributingFactors: z.array(z.string()).readonly(),
    actionItems: z.array(PostmortemActionItemSchema).readonly(),
    commitSha: CommitShaSchema.optional(),
  })
  .readonly()
export type PostmortemSubmission = z.infer<typeof PostmortemSubmissionSchema>

export const PostmortemCheckSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    passed: z.boolean(),
    message: z.string().min(1),
  })
  .readonly()
export type PostmortemCheck = z.infer<typeof PostmortemCheckSchema>

export const PostmortemCheckResultSchema = z
  .object({
    attemptId: AttemptIdSchema,
    checkedAt: z.number(),
    outcome: OutcomeSchema,
    checks: z.array(PostmortemCheckSchema).readonly(),
  })
  .readonly()
export type PostmortemCheckResult = z.infer<typeof PostmortemCheckResultSchema>

export const RematchSubmissionSchema = z
  .object({
    whereAiWasFaster: z.string(),
    whereAiWasWrong: z.string(),
  })
  .readonly()
export type RematchSubmission = z.infer<typeof RematchSubmissionSchema>

export const RematchRecordSchema = z
  .object({
    attemptId: AttemptIdSchema,
    submittedAt: z.number(),
    comparison: RematchSubmissionSchema,
  })
  .readonly()
export type RematchRecord = z.infer<typeof RematchRecordSchema>

const preventionFields = { exerciseId: ExerciseIdSchema }

const replayFields = {
  ...preventionFields,
  commitSha: CommitShaSchema,
  submittedAt: z.number(),
}

export const PreventionNotSubmittedSchema = z
  .object({ ...preventionFields, status: z.literal('not_submitted') })
  .readonly()

export const PreventionPendingSchema = z
  .object({ ...replayFields, status: z.literal('pending') })
  .readonly()

export const PreventionCaughtSchema = z
  .object({ ...replayFields, status: z.literal('caught'), verifiedAt: z.number() })
  .readonly()

export const PreventionMissedSchema = z
  .object({ ...replayFields, status: z.literal('missed'), verifiedAt: z.number() })
  .readonly()

export const PreventionStatusSchema = z.discriminatedUnion('status', [
  PreventionNotSubmittedSchema,
  PreventionPendingSchema,
  PreventionCaughtSchema,
  PreventionMissedSchema,
])
export type PreventionStatus = z.infer<typeof PreventionStatusSchema>

export const ActReviewSummarySchema = z
  .object({
    actId: ActIdSchema,
    outagesReviewed: z.int().nonnegative(),
    meanTimeToDetectMs: z.int().nonnegative(),
    meanTimeToMitigateMs: z.int().nonnegative(),
    pagesTaken: z.int().nonnegative(),
    budgetSpentPercent: z.number().nonnegative(),
    toilHours: z.number().nonnegative(),
  })
  .readonly()
export type ActReviewSummary = z.infer<typeof ActReviewSummarySchema>
