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
import {
  actProgress,
  isModuleUnlocked,
  nextModule,
  outageNeedsNewVariant,
  standing,
  type Exercise,
  type Grade,
  type Lecture,
  type Module,
  type Pressure,
} from './course'
import { parseModuleId } from './ids'
import { none, some } from './option'
import { isOk } from './result'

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
