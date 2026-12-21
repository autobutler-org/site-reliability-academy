import { ActIdSchema, ExerciseIdSchema, LectureIdSchema, ModuleIdSchema } from '@sra/domain/ids'
import { z } from 'zod'

const TextSchema = z.string().regex(/\S/, 'must not be blank')
const PlaceSchema = z.int().positive()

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
    exercise: PracticeExerciseSchema.readonly(),
  })
  .readonly()

export const RunsInSchema = z.enum(['browser', 'cluster', 'both'])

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

export type Exercise = z.infer<typeof ExerciseSchema>
export type Lecture = z.infer<typeof LectureSchema>
export type InterviewRound = z.infer<typeof InterviewRoundSchema>
export type Module = z.infer<typeof ModuleSchema>
export type Act = z.infer<typeof ActSchema>
export type Course = z.infer<typeof CourseSchema>
