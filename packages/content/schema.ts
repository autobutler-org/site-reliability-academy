import { ActIdSchema, ExerciseIdSchema, LectureIdSchema, ModuleIdSchema } from '@sra/domain/ids'
import {
  LabRuntimeSpecSchema,
  RuntimeModeSchema,
  runtimeModeOf,
  type RuntimeKind,
  type RuntimeMode,
} from '@sra/domain/runtime'
import { FaultSchema } from '@sra/domain/contract/scenario'
import { RunsInSchema, type RunsIn } from '@sra/domain/scenario'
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

export const LabBaselineSchema = z
  .strictObject({
    id: SlugSchema,
    description: TextSchema,
    parameters: z.record(z.string(), z.string()).readonly().optional(),
  })
  .readonly()

type LabReference = {
  readonly field: 'missionId' | 'scenarioId'
  readonly runtime: RuntimeKind
  readonly names: string
}

const LAB_REFERENCES: readonly LabReference[] = [
  { field: 'missionId', runtime: 'linux-shell', names: 'the terminal mission' },
  { field: 'scenarioId', runtime: 'netpath', names: 'the follow-the-packet scenario' },
]

export const ExerciseRuntimeSchema = z
  .strictObject({
    mode: RuntimeModeSchema,
    ...LabRuntimeSpecSchema.unwrap().shape,
    baseline: LabBaselineSchema,
    fault: z.strictObject(FaultSchema.unwrap().shape).readonly(),
    missionId: SlugSchema.optional(),
    scenarioId: SlugSchema.optional(),
  })
  .superRefine((runtime, context) => {
    runtime.fallbackOrder.forEach((kind, index) => {
      if (runtimeModeOf(kind) !== runtime.mode) {
        context.addIssue({
          code: 'custom',
          path: ['fallbackOrder', index],
          message: `"${kind}" runs in ${runtimeModeOf(kind)} mode, but this exercise declares mode "${runtime.mode}"`,
        })
      }
    })
    LAB_REFERENCES.forEach(({ field, runtime: kind, names }) => {
      const needed = runtime.fallbackOrder.includes(kind)
      if (needed !== (runtime[field] !== undefined)) {
        context.addIssue({
          code: 'custom',
          path: [field],
          message: needed
            ? `must name ${names} that "${kind}" runs`
            : `is only for an exercise whose fallbackOrder lists "${kind}"`,
        })
      }
    })
  })
  .readonly()

export const PracticeExerciseSchema = z.strictObject({
  pressure: z.literal('practice'),
  id: ExerciseIdSchema,
  title: TextSchema,
  runtime: ExerciseRuntimeSchema.optional(),
})

export const OutageSchema = z.strictObject({
  pressure: z.literal('module_final'),
  id: ExerciseIdSchema,
  title: TextSchema,
  summary: TextSchema,
  runtime: ExerciseRuntimeSchema.optional(),
})

export const ActFinalSchema = z.strictObject({
  pressure: z.literal('act_final'),
  id: ExerciseIdSchema,
  title: TextSchema,
  runtime: ExerciseRuntimeSchema.optional(),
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

const MODES_OF_RUNS_IN: Readonly<Record<RunsIn, readonly RuntimeMode[]>> = {
  browser: ['browser'],
  cluster: ['cluster'],
  both: ['browser', 'cluster'],
}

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
  .superRefine((module, context) => {
    const declared: readonly {
      readonly path: readonly PropertyKey[]
      readonly mode: RuntimeMode | undefined
    }[] = [
      ...module.lectures.map((lecture, index) => ({
        path: ['lectures', index, 'exercise', 'runtime', 'mode'],
        mode: lecture.exercise.runtime?.mode,
      })),
      { path: ['outage', 'runtime', 'mode'], mode: module.outage.runtime?.mode },
    ]
    declared.forEach(({ path, mode }) => {
      if (mode !== undefined && !MODES_OF_RUNS_IN[module.runsIn].includes(mode)) {
        context.addIssue({
          code: 'custom',
          path: [...path],
          message: `mode "${mode}" does not fit a module that runs in "${module.runsIn}"`,
        })
      }
    })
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
export type ExerciseRuntime = z.infer<typeof ExerciseRuntimeSchema>
export type Exercise = z.infer<typeof ExerciseSchema>
export type Lecture = z.infer<typeof LectureSchema>
export type InterviewRound = z.infer<typeof InterviewRoundSchema>
export type Module = z.infer<typeof ModuleSchema>
export type Act = z.infer<typeof ActSchema>
export type Course = z.infer<typeof CourseSchema>
export type HumorMoment = z.infer<typeof HumorMomentSchema>
export type HumorEntry = z.infer<typeof HumorEntrySchema>
export type HumorBank = z.infer<typeof HumorBankSchema>
