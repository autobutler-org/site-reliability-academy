import { pipe } from './fn'
import type { ActId, ExerciseId, LectureId, ModuleId } from './ids'
import { fromNullable, match, none, type Option } from './option'

export type Pressure = 'practice' | 'module_final' | 'act_final'

export type PracticeExercise = {
  readonly pressure: 'practice'
  readonly id: ExerciseId
  readonly title: string
}

export type Outage = {
  readonly pressure: 'module_final'
  readonly id: ExerciseId
  readonly title: string
  readonly summary: string
}

export type ActFinal = {
  readonly pressure: 'act_final'
  readonly id: ExerciseId
  readonly title: string
}

export type Exercise = PracticeExercise | Outage | ActFinal

export type LectureQuizOption = {
  readonly id: string
  readonly label: string
}

export type LectureQuizQuestion = {
  readonly id: string
  readonly prompt: string
  readonly options: readonly LectureQuizOption[]
  readonly correctOptionId: string
  readonly explanation: string
}

export type Lecture = {
  readonly id: LectureId
  readonly title: string
  readonly brief?: string | undefined
  readonly transcript?: string | undefined
  readonly quiz?: readonly LectureQuizQuestion[] | undefined
  readonly exercise: PracticeExercise
}

export type RunsIn = 'browser' | 'cluster' | 'both'

export type Module = {
  readonly id: ModuleId
  readonly number: number
  readonly title: string
  readonly runsIn: RunsIn
  readonly lectures: readonly Lecture[]
  readonly outage: Outage
}

export type Act = {
  readonly id: ActId
  readonly number: number
  readonly title: string
  readonly modules: readonly Module[]
  readonly final: ActFinal
}

export type Course = {
  readonly acts: readonly Act[]
}

export type Grade = {
  readonly exerciseId: ExerciseId
  readonly outcome: 'passed' | 'failed'
}

export type Standing =
  | { readonly status: 'unattempted' }
  | { readonly status: 'failed'; readonly failures: number }
  | { readonly status: 'passed' }

export type ActProgress = {
  readonly modulesPassed: number
  readonly moduleCount: number
  readonly final: Standing
}

type GatedModule = {
  readonly module: Module
  readonly gate: Option<ExerciseId>
}

const gatedModules = (course: Course): readonly GatedModule[] =>
  course.acts.flatMap((act, actIndex) =>
    act.modules.map((module, moduleIndex) => ({
      module,
      gate: fromNullable(
        act.modules[moduleIndex - 1]?.outage.id ?? course.acts[actIndex - 1]?.final.id
      ),
    }))
  )

export const standing = (grades: readonly Grade[], exerciseId: ExerciseId): Standing => {
  const own = grades.filter((grade) => grade.exerciseId === exerciseId)
  const failures = own.filter((grade) => grade.outcome === 'failed').length
  return own.length > failures
    ? { status: 'passed' }
    : failures > 0
      ? { status: 'failed', failures }
      : { status: 'unattempted' }
}

const hasPassed = (grades: readonly Grade[], exerciseId: ExerciseId): boolean =>
  standing(grades, exerciseId).status === 'passed'

export const nextModule = (course: Course, moduleId: ModuleId): Option<Module> => {
  const modules = course.acts.flatMap((act) => act.modules)
  const index = modules.findIndex((module) => module.id === moduleId)
  return index === -1 ? none : fromNullable(modules[index + 1])
}

export const isModuleUnlocked = (
  course: Course,
  grades: readonly Grade[],
  moduleId: ModuleId
): boolean =>
  pipe(
    gatedModules(course).find(({ module }) => module.id === moduleId),
    fromNullable,
    match({
      none: () => false,
      some: ({ gate }) =>
        pipe(
          gate,
          match({ none: () => true, some: (exerciseId) => hasPassed(grades, exerciseId) })
        ),
    })
  )

export const outageNeedsNewVariant = (grades: readonly Grade[], module: Module): boolean =>
  standing(grades, module.outage.id).status === 'failed'

export const actProgress = (grades: readonly Grade[], act: Act): ActProgress => ({
  modulesPassed: act.modules.filter((module) => hasPassed(grades, module.outage.id)).length,
  moduleCount: act.modules.length,
  final: standing(grades, act.final.id),
})
