import { describe, expect, expectTypeOf, it } from 'vitest'

import {
  act1,
  act2,
  emptyAct,
  exerciseId,
  module1,
  module2,
  module3,
  module4,
  sampleCourse,
} from './__fixtures__/sampleCourse'
import { integers, shuffle, uint32s } from './__fixtures__/samples'
import {
  actProgress,
  isModuleUnlocked,
  nextModule,
  outageNeedsNewVariant,
  standing,
  type Act,
  type Course,
  type Exercise,
  type Grade,
  type Lecture,
  type Module,
  type Pressure,
  type RunsIn,
} from './course'
import { pipe } from './fn'
import {
  parseActId,
  parseLectureId,
  parseModuleId,
  type ActId,
  type ExerciseId,
  type LectureId,
  type ModuleId,
} from './ids'
import { isSome, none, some, type Option } from './option'
import { getOrElse, isOk, type Result } from './result'

const passed = (exercise: Exercise): Grade => ({ exerciseId: exercise.id, outcome: 'passed' })
const failed = (exercise: Exercise): Grade => ({ exerciseId: exercise.id, outcome: 'failed' })

const modules = [module1, module2, module3, module4]

const unlocked = (grades: readonly Grade[]): readonly number[] =>
  modules
    .filter((module) => isModuleUnlocked(sampleCourse, grades, module.id))
    .map((module) => module.number)

describe('the course types', () => {
  it('give every exercise one of the three pressure levels', () => {
    expectTypeOf<Exercise['pressure']>().toEqualTypeOf<Pressure>()
    expectTypeOf<Lecture['exercise']['pressure']>().toEqualTypeOf<'practice'>()
    expectTypeOf<Module['outage']['pressure']>().toEqualTypeOf<'module_final'>()
    expect(act1.final.pressure).toBe('act_final')
  })

  it('have each module declare where it runs', () => {
    expectTypeOf<Module['runsIn']>().toEqualTypeOf<'browser' | 'cluster' | 'both'>()
    expect(modules.map((module) => module.runsIn)).toEqual([
      'browser',
      'both',
      'cluster',
      'cluster',
    ])
  })
})

describe('nextModule', () => {
  it('is the following module in the same act', () => {
    expect(nextModule(sampleCourse, module1.id)).toEqual(some(module2))
  })

  it('crosses into the next act after the last module of an act', () => {
    expect(nextModule(sampleCourse, module2.id)).toEqual(some(module3))
  })

  it('is none after the last module of the course', () => {
    expect(nextModule(sampleCourse, module4.id)).toEqual(none)
  })

  it('is none for a module the course does not have', () => {
    expect(nextModule({ acts: [act1] }, module3.id)).toEqual(none)
  })
})

describe('standing', () => {
  it('is unattempted without a grade for the exercise', () => {
    expect(standing([], module1.outage.id)).toEqual({ status: 'unattempted' })
    expect(standing([passed(module2.outage)], module1.outage.id)).toEqual({
      status: 'unattempted',
    })
  })

  it('counts the failures until a pass', () => {
    expect(standing([failed(module1.outage), failed(module1.outage)], module1.outage.id)).toEqual({
      status: 'failed',
      failures: 2,
    })
  })

  it('is passed once any grade passes, in either order', () => {
    const grades = [failed(module1.outage), passed(module1.outage), failed(module1.outage)]
    expect(standing(grades, module1.outage.id)).toEqual({ status: 'passed' })
  })
})

describe('isModuleUnlocked', () => {
  it('opens only the first module to a learner with no grades', () => {
    expect(unlocked([])).toEqual([1])
  })

  it('opens the next module when the outage before it is passed', () => {
    expect(unlocked([passed(module1.outage)])).toEqual([1, 2])
  })

  it('keeps the next module locked while the outage is failed', () => {
    expect(unlocked([failed(module1.outage), failed(module1.outage)])).toEqual([1])
    expect(unlocked([failed(module1.outage), passed(module1.outage)])).toEqual([1, 2])
  })

  it('does not open a module for passing its practice exercises', () => {
    const grades = [
      ...module1.lectures.map((lecture) => passed(lecture.exercise)),
      ...module2.lectures.map((lecture) => passed(lecture.exercise)),
    ]
    expect(unlocked(grades)).toEqual([1])
  })

  it('opens the next act with the act final, not with the last outage of the act', () => {
    const outages = [passed(module1.outage), passed(module2.outage)]
    expect(unlocked(outages)).toEqual([1, 2])
    expect(unlocked([...outages, failed(act1.final)])).toEqual([1, 2])
    expect(unlocked([...outages, passed(act1.final)])).toEqual([1, 2, 3])
  })

  it('opens the second module of a later act with the outage before it', () => {
    const grades = [
      passed(module1.outage),
      passed(module2.outage),
      passed(act1.final),
      passed(module3.outage),
    ]
    expect(unlocked(grades)).toEqual([1, 2, 3, 4])
  })

  it('reads nothing but the grades: the same grades give the same answer', () => {
    const grades = [passed(module1.outage)]
    expect(isModuleUnlocked(sampleCourse, grades, module2.id)).toBe(
      isModuleUnlocked(sampleCourse, [...grades], module2.id)
    )
  })

  it('ignores grades for exercises the course does not have', () => {
    expect(unlocked([{ exerciseId: exerciseId('elsewhere'), outcome: 'passed' }])).toEqual([1])
  })

  it('is false for a module the course does not have', () => {
    const unknown = parseModuleId('module-99')
    expect(isOk(unknown) && isModuleUnlocked(sampleCourse, [], unknown.value)).toBe(false)
    expect(isModuleUnlocked({ acts: [act2] }, [passed(module1.outage)], module2.id)).toBe(false)
  })
})

describe('outageNeedsNewVariant', () => {
  it('is false before the first attempt', () => {
    expect(outageNeedsNewVariant([], module1)).toBe(false)
  })

  it('is true after a failed outage', () => {
    expect(outageNeedsNewVariant([failed(module1.outage)], module1)).toBe(true)
    expect(outageNeedsNewVariant([failed(module1.outage)], module2)).toBe(false)
  })

  it('is false once the outage is passed', () => {
    expect(outageNeedsNewVariant([failed(module1.outage), passed(module1.outage)], module1)).toBe(
      false
    )
  })
})

describe('actProgress', () => {
  it('starts at nothing passed', () => {
    expect(actProgress([], act1)).toEqual({
      modulesPassed: 0,
      moduleCount: 2,
      final: { status: 'unattempted' },
    })
  })

  it('counts a module once its outage is passed, and only for its own act', () => {
    const grades = [passed(module1.outage), failed(module2.outage), passed(module3.outage)]
    expect(actProgress(grades, act1)).toEqual({
      modulesPassed: 1,
      moduleCount: 2,
      final: { status: 'unattempted' },
    })
    expect(actProgress(grades, act2).modulesPassed).toBe(1)
  })

  it('reports the act final beside the modules', () => {
    const outages = [passed(module1.outage), passed(module2.outage)]
    expect(actProgress([...outages, failed(act1.final)], act1)).toEqual({
      modulesPassed: 2,
      moduleCount: 2,
      final: { status: 'failed', failures: 1 },
    })
    expect(actProgress([...outages, passed(act1.final)], act1).final).toEqual({
      status: 'passed',
    })
  })

  it('handles an act with no modules yet', () => {
    expect(actProgress([], emptyAct)).toEqual({
      modulesPassed: 0,
      moduleCount: 0,
      final: { status: 'unattempted' },
    })
  })
})

describe('course laws, over many generated courses and grade logs', () => {
  const must = <T>(parsed: Result<T, unknown>): T =>
    pipe(
      parsed,
      getOrElse((): T => {
        // eslint-disable-next-line no-restricted-syntax -- generated test ids are always non-empty
        throw new Error('Unexpected parse failure in generated course fixture')
      })
    )

  const actId = (raw: string): ActId => must(parseActId(raw))
  const moduleId = (raw: string): ModuleId => must(parseModuleId(raw))
  const lectureId = (raw: string): LectureId => must(parseLectureId(raw))
  const runsInValues: readonly RunsIn[] = ['browser', 'cluster', 'both']

  const buildCourse = (seed: number): Course => {
    const raw = uint32s(seed)
    const actCount = 1 + ((raw[0] ?? 0) % 4)
    const acts: readonly Act[] = Array.from({ length: actCount }, (_, actIndex) => {
      const moduleCount = (raw[actIndex + 1] ?? 0) % 4
      const modules: readonly Module[] = Array.from({ length: moduleCount }, (_, moduleIndex) => {
        const key = `${seed}-${actIndex}-${moduleIndex}`
        const lectureCount = (raw[actIndex * 4 + moduleIndex + 5] ?? 0) % 3
        const lectures: readonly Lecture[] = Array.from(
          { length: lectureCount },
          (_, lectureIndex) => ({
            id: lectureId(`lecture-${key}-${lectureIndex}`),
            title: `Lecture ${lectureIndex + 1}`,
            exercise: {
              pressure: 'practice',
              id: exerciseId(`practice-${key}-${lectureIndex}`),
              title: `Practice ${lectureIndex + 1}`,
            },
          })
        )
        return {
          id: moduleId(`module-${key}`),
          number: moduleIndex + 1,
          title: `Module ${moduleIndex + 1}`,
          runsIn: runsInValues[(actIndex + moduleIndex + seed) % runsInValues.length] ?? 'browser',
          lectures,
          outage: {
            pressure: 'module_final',
            id: exerciseId(`outage-${key}`),
            title: `Outage ${key}`,
            summary: `Summary ${key}`,
          },
        }
      })
      return {
        id: actId(`act-${seed}-${actIndex}`),
        number: actIndex + 1,
        title: `Act ${actIndex + 1}`,
        modules,
        final: {
          pressure: 'act_final',
          id: exerciseId(`final-${seed}-${actIndex}`),
          title: `Final ${actIndex + 1}`,
        },
      }
    })
    return { acts }
  }

  const allExercises = (course: Course): readonly ExerciseId[] =>
    course.acts.flatMap((act) => [
      ...act.modules.flatMap((module) => [
        ...module.lectures.map((lecture) => lecture.exercise.id),
        module.outage.id,
      ]),
      act.final.id,
    ])

  const practiceExercises = (course: Course): readonly ExerciseId[] =>
    course.acts.flatMap((act) =>
      act.modules.flatMap((module) => module.lectures.map((lecture) => lecture.exercise.id))
    )

  const buildGrades = (seed: number, pool: readonly ExerciseId[]): readonly Grade[] => {
    const extra = exerciseId(`unrelated-${seed}`)
    const candidates: readonly ExerciseId[] = [...pool, extra]
    const picks = integers(seed + 100)
    const length = Math.abs(picks[0] ?? 0) % 18
    return Array.from({ length }, (_, index) => {
      const n = picks[index + 1] ?? 0
      const target = candidates[Math.abs(n) % candidates.length] ?? extra
      return {
        exerciseId: target,
        outcome: n % 3 === 0 ? 'passed' : 'failed',
      }
    })
  }

  const scenarios = Array.from({ length: 200 }, (_, seed) => {
    const course = buildCourse(seed + 1)
    const exercises = allExercises(course)
    const grades = buildGrades(seed + 1, exercises)
    return { seed: seed + 1, course, exercises, grades }
  })

  it('standing is order-invariant, monotone once passed, and counts failures accurately', () => {
    scenarios.forEach(({ seed, exercises, grades }) => {
      const permuted = shuffle(seed + 7, grades)
      const unrelated: Grade = { exerciseId: exerciseId(`alien-${seed}`), outcome: 'passed' }

      exercises.forEach((id) => {
        const result = standing(grades, id)
        expect(standing(permuted, id)).toEqual(result)
        expect(standing([...grades, unrelated], id)).toEqual(result)

        const own = grades.filter((grade) => grade.exerciseId === id)
        const hasPass = own.some((grade) => grade.outcome === 'passed')
        const failCount = own.filter((grade) => grade.outcome === 'failed').length

        if (hasPass) {
          expect(result).toEqual({ status: 'passed' })
          expect(standing([...grades, { exerciseId: id, outcome: 'failed' }], id)).toEqual({
            status: 'passed',
          })
        } else if (failCount > 0) {
          expect(result).toEqual({ status: 'failed', failures: failCount })
        } else {
          expect(result).toEqual({ status: 'unattempted' })
        }

        expect(standing([...grades, { exerciseId: id, outcome: 'passed' }], id)).toEqual({
          status: 'passed',
        })
      })
    })
  })

  it('nextModule walks every module in flat order across acts and stops at none', () => {
    const walk = (course: Course, current: Module): readonly ModuleId[] => {
      const step = (cursor: Option<Module>, visited: readonly ModuleId[]): readonly ModuleId[] =>
        isSome(cursor)
          ? step(nextModule(course, cursor.value.id), [...visited, cursor.value.id])
          : visited
      return step(some(current), [])
    }

    scenarios.forEach(({ seed, course }) => {
      const flat = course.acts.flatMap((act) => act.modules)
      const first = flat[0]
      if (first !== undefined) {
        expect(walk(course, first)).toEqual(flat.map((module) => module.id))
      }
      expect(nextModule(course, moduleId(`missing-${seed}`))).toEqual(none)
    })
  })

  it('isModuleUnlocked is order-invariant, monotone under passes, unaffected by practice or failures, and matches the gate', () => {
    scenarios.forEach(({ seed, course, grades }) => {
      const permuted = shuffle(seed + 13, grades)
      const extraPractice: readonly Grade[] = practiceExercises(course).map((id) => ({
        exerciseId: id,
        outcome: 'passed',
      }))

      course.acts.forEach((act, actIndex) => {
        act.modules.forEach((module, moduleIndex) => {
          const unlockedNow = isModuleUnlocked(course, grades, module.id)
          expect(isModuleUnlocked(course, permuted, module.id)).toBe(unlockedNow)
          expect(isModuleUnlocked(course, [...grades, ...extraPractice], module.id)).toBe(
            unlockedNow
          )
          expect(
            isModuleUnlocked(
              course,
              [...grades, { exerciseId: module.outage.id, outcome: 'failed' }],
              module.id
            )
          ).toBe(unlockedNow)

          const gateId =
            act.modules[moduleIndex - 1]?.outage.id ?? course.acts[actIndex - 1]?.final.id
          const expectedUnlocked =
            gateId === undefined ? true : standing(grades, gateId).status === 'passed'
          expect(unlockedNow).toBe(expectedUnlocked)

          if (unlockedNow && gateId !== undefined) {
            expect(
              isModuleUnlocked(
                course,
                [...grades, { exerciseId: gateId, outcome: 'passed' }],
                module.id
              )
            ).toBe(true)
          }
        })
      })

      expect(isModuleUnlocked(course, grades, moduleId(`missing-${seed}`))).toBe(false)
    })
  })

  it('outageNeedsNewVariant and actProgress obey monotonicity, bounds, and order invariance', () => {
    scenarios.forEach(({ seed, course, grades }) => {
      const permuted = shuffle(seed + 19, grades)
      const unrelated: Grade = { exerciseId: exerciseId(`alien-${seed}`), outcome: 'passed' }

      course.acts.forEach((act) => {
        const progress = actProgress(grades, act)
        expect(actProgress(permuted, act)).toEqual(progress)
        expect(actProgress([...grades, unrelated], act)).toEqual(progress)
        expect(progress.moduleCount).toBe(act.modules.length)
        expect(progress.modulesPassed).toBeGreaterThanOrEqual(0)
        expect(progress.modulesPassed).toBeLessThanOrEqual(progress.moduleCount)
        expect(progress.final).toEqual(standing(grades, act.final.id))

        act.modules.forEach((module) => {
          const needsNew = outageNeedsNewVariant(grades, module)
          expect(outageNeedsNewVariant(permuted, module)).toBe(needsNew)
          expect(needsNew).toBe(standing(grades, module.outage.id).status === 'failed')

          const afterPass = actProgress(
            [...grades, { exerciseId: module.outage.id, outcome: 'passed' }],
            act
          )
          expect(afterPass.modulesPassed).toBeGreaterThanOrEqual(progress.modulesPassed)
        })
      })
    })
  })
})
