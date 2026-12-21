import type { Act, ActFinal, Course, Lecture, Module, Outage, RunsIn } from '../course'
import { pipe } from '../fn'
import {
  parseActId,
  parseExerciseId,
  parseLectureId,
  parseModuleId,
  parseSeed,
  type ExerciseId,
  type Seed,
} from '../ids'
import type { ParseIssue } from '../parse'
import { getOrElse, type Result } from '../result'

const valid = <T>(parsed: Result<T, readonly ParseIssue[]>): T =>
  pipe(
    parsed,
    getOrElse((issues: readonly ParseIssue[]): T => {
      // eslint-disable-next-line no-restricted-syntax -- an id this fixture spells wrong is a bug in the fixture
      throw new Error(`Bad sample id: ${JSON.stringify(issues)}`)
    })
  )

export const exerciseId = (raw: string): ExerciseId => valid(parseExerciseId(raw))

export const seed = (raw: number): Seed => valid(parseSeed(raw))

const lecture = (slug: string): Lecture => ({
  id: valid(parseLectureId(`lecture-${slug}`)),
  title: `Lecture ${slug}`,
  exercise: {
    pressure: 'practice',
    id: exerciseId(`exercise-${slug}`),
    title: `Exercise ${slug}`,
  },
})

const outage = (slug: string): Outage => ({
  pressure: 'module_final',
  id: exerciseId(`outage-${slug}`),
  title: `Outage ${slug}`,
  summary: `The outage that ends module ${slug}.`,
})

const module = (number: number, runsIn: RunsIn): Module => ({
  id: valid(parseModuleId(`module-${number}`)),
  number,
  title: `Module ${number}`,
  runsIn,
  lectures: [lecture(`${number}a`), lecture(`${number}b`)],
  outage: outage(`${number}`),
})

const actFinal = (number: number): ActFinal => ({
  pressure: 'act_final',
  id: exerciseId(`final-${number}`),
  title: `Act ${number} final`,
})

const act = (number: number, modules: readonly Module[]): Act => ({
  id: valid(parseActId(`act-${number}`)),
  number,
  title: `Act ${number}`,
  modules,
  final: actFinal(number),
})

export const module1 = module(1, 'browser')
export const module2 = module(2, 'both')
export const module3 = module(3, 'cluster')
export const module4 = module(4, 'cluster')

export const act1 = act(1, [module1, module2])
export const act2 = act(2, [module3, module4])
export const emptyAct = act(3, [])

export const sampleCourse: Course = { acts: [act1, act2] }
