import { ActIdSchema, ExerciseIdSchema, LectureIdSchema, ModuleIdSchema } from '@sra/domain/ids'
import { RunsInSchema } from '@sra/domain/scenario'
import { z } from 'zod'

const TextSchema = z.string().regex(/\S/, 'must not be blank')
const SlugSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be a lowercase kebab-case slug')
const PlaceSchema = z.int().positive()

export const LectureQuizOptionSchema = z
  .strictObject({
    id: SlugSchema,
    label: TextSchema,
  })
  .readonly()

export const LectureQuizQuestionSchema = z
  .strictObject({
    id: SlugSchema,
    prompt: TextSchema,
    options: z.array(LectureQuizOptionSchema).min(2).readonly(),
    correctOptionId: SlugSchema,
    explanation: TextSchema,
  })
  .readonly()

export const PracticeExerciseSchema = z.strictObject({
  pressure: z.literal('practice'),
  id: ExerciseIdSchema,
  title: TextSchema,
})

export const OutageSchema = z.strictObject({
  pressure: z.literal('module_final'),
  id: ExerciseIdSchema,
  title: TextSchema,
  summary: TextSchema,
})

export const ActFinalSchema = z.strictObject({
  pressure: z.literal('act_final'),
  id: ExerciseIdSchema,
  title: TextSchema,
})

export const ExerciseSchema = z
  .discriminatedUnion('pressure', [PracticeExerciseSchema, OutageSchema, ActFinalSchema])
  .readonly()

export const LectureSchema = z
  .strictObject({
    id: LectureIdSchema,
    title: TextSchema,
    brief: TextSchema.optional(),
    transcript: TextSchema.optional(),
    quiz: z.array(LectureQuizQuestionSchema).min(1).readonly().optional(),
    exercise: PracticeExerciseSchema.readonly(),
  })
  .readonly()

export const InterviewRoundSchema = z.enum([
  'reliability',
  'fundamentals',
  'kubernetes',
  'troubleshooting',
  'incident',
  'behavioral',
  'coding',
  'release',
  'cloud',
  'security',
  'design',
  'distributed_systems',
  'ai',
])

export const ModuleSchema = z
  .strictObject({
    id: ModuleIdSchema,
    number: PlaceSchema,
    title: TextSchema,
    runsIn: RunsInSchema,
    rounds: z.array(InterviewRoundSchema).min(1).readonly(),
    lectures: z.array(LectureSchema).readonly(),
    outage: OutageSchema.readonly(),
  })
  .readonly()

export const ActSchema = z
  .strictObject({
    id: ActIdSchema,
    number: PlaceSchema,
    title: TextSchema,
    modules: z.array(ModuleSchema).readonly(),
    final: ActFinalSchema.readonly(),
  })
  .readonly()

export const CourseSchema = z.strictObject({ acts: z.array(ActSchema).readonly() }).readonly()

export const HumorMomentSchema = z.enum(['incident_resolved', 'status_all_clear'])

export const HumorEntrySchema = z
  .strictObject({
    id: SlugSchema,
    moment: HumorMomentSchema,
    speaker: TextSchema,
    role: TextSchema,
    line: TextSchema,
    altText: TextSchema,
  })
  .readonly()

export const HumorBankSchema = z
  .strictObject({
    entries: z.array(HumorEntrySchema).min(1).readonly(),
  })
  .readonly()

export type LectureQuizOption = z.infer<typeof LectureQuizOptionSchema>
export type LectureQuizQuestion = z.infer<typeof LectureQuizQuestionSchema>
export type Exercise = z.infer<typeof ExerciseSchema>
export type Lecture = z.infer<typeof LectureSchema>
export type InterviewRound = z.infer<typeof InterviewRoundSchema>
export type Module = z.infer<typeof ModuleSchema>
export type Act = z.infer<typeof ActSchema>
export type Course = z.infer<typeof CourseSchema>
export type HumorMoment = z.infer<typeof HumorMomentSchema>
export type HumorEntry = z.infer<typeof HumorEntrySchema>
export type HumorBank = z.infer<typeof HumorBankSchema>
