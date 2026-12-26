import { runtimeModeOf } from '@sra/domain/runtime'
import { describe, expect, it } from 'vitest'

import act1 from './outline/act-1.json'
import { loadOutline } from './outline'
import { formatFileError, parseFiles } from './parse'
import type { Exercise, Module } from './schema'

const FILE = 'packages/content/outline/act-1.json'

const exercisesOf = (module: Module): readonly Exercise[] => [
  ...module.lectures.map((lecture) => lecture.exercise),
  module.outage,
]

const errorsOf = (raw: unknown): readonly string[] => {
  const parsed = parseFiles([{ file: FILE, raw }])
  return parsed.kind === 'err' ? parsed.error.map(formatFileError) : []
}

const inFirstModule = (change: (module: (typeof act1.modules)[number]) => unknown): unknown => ({
  ...act1,
  modules: act1.modules.map((module, index) => (index === 0 ? change(module) : module)),
})

const withFirstOutageRuntime = (runtime: Readonly<Record<string, unknown>>): unknown =>
  inFirstModule((module) => ({
    ...module,
    outage: { ...module.outage, runtime: { ...module.outage.runtime, ...runtime } },
  }))

describe('the course outline', () => {
  it('loads and validates', () => {
    const outline = loadOutline()

    expect(outline.kind === 'err' ? outline.error.map(formatFileError) : []).toEqual([])
  })

  it('holds every act and module of the course design', () => {
    const outline = loadOutline()

    expect(
      outline.kind === 'ok' && outline.value.acts.map((act) => [act.title, act.modules.length])
    ).toEqual([
      ['Foundations', 8],
      ['On call', 9],
      ['Change', 10],
      ['Seeing', 9],
      ['Resilience', 13],
      ['AI', 7],
      ['The loop', 2],
    ])
  })
})

describe('Act I in the outline', () => {
  const outline = loadOutline()
  const modules = outline.kind === 'ok' ? (outline.value.acts[0]?.modules ?? []) : []

  it('gives every module lectures, each with a written brief, a quiz and a paired practice exercise', () => {
    expect(modules.map((module) => module.lectures.length)).toEqual([2, 2, 2, 2, 2, 2, 2, 2])
    expect(
      modules
        .flatMap((module) => module.lectures)
        .filter((lecture) => lecture.brief === undefined || lecture.quiz === undefined)
        .map((lecture) => lecture.id)
    ).toEqual([])
  })

  it('declares a browser runtime on every exercise, and never the v86 box the site does not serve', () => {
    const final = outline.kind === 'ok' ? outline.value.acts[0]?.final : undefined
    const exercises = [...modules.flatMap(exercisesOf), ...(final ? [final] : [])]

    expect(exercises).toHaveLength(25)
    expect(
      exercises
        .filter(
          ({ runtime }) =>
            runtime === undefined ||
            runtime.mode !== 'browser' ||
            runtime.fallbackOrder.includes('v86-linux')
        )
        .map((exercise) => exercise.id)
    ).toEqual([])
  })

  it('binds each module to the lab the course design names for it', () => {
    expect(
      modules.map((module) => [
        ...new Set(exercisesOf(module).map((exercise) => exercise.runtime?.fallbackOrder.at(-1))),
      ])
    ).toEqual([
      ['feauxbernetes'],
      ['linux-shell'],
      ['netpath'],
      ['feauxbernetes'],
      ['feauxbernetes'],
      ['feauxbernetes'],
      ['netpath'],
      ['feauxbernetes'],
    ])
  })
})

describe('Act II in the outline', () => {
  const outline = loadOutline()
  const actTwo = outline.kind === 'ok' ? outline.value.acts[1] : undefined
  const modules = actTwo?.modules ?? []

  it('gives every Act II module lectures, each with a written brief, a quiz and a paired practice exercise', () => {
    expect(modules.map((module) => module.lectures.length)).toEqual([2, 2, 2, 2, 2, 2, 2, 2, 2])
    expect(
      modules
        .flatMap((module) => module.lectures)
        .filter((lecture) => lecture.brief === undefined || lecture.quiz === undefined)
        .map((lecture) => lecture.id)
    ).toEqual([])
  })

  it('declares a simulated-telemetry browser runtime on every Act II exercise and final, and never v86-linux', () => {
    const final = actTwo?.final
    const exercises = [...modules.flatMap(exercisesOf), ...(final ? [final] : [])]

    expect(exercises).toHaveLength(28)
    expect(
      exercises
        .filter(
          ({ runtime }) =>
            runtime === undefined ||
            runtime.mode !== 'browser' ||
            runtime.telemetry !== 'simulated' ||
            runtime.fallbackOrder.includes('v86-linux')
        )
        .map((exercise) => exercise.id)
    ).toEqual([])
  })

  it('binds every Act II module to browser labs, makes 2.4 a real rematch of 2.2, and pushes 2.9 past Act I expiry', () => {
    expect(
      modules.map((module) => [
        ...new Set(exercisesOf(module).map((exercise) => exercise.runtime?.fallbackOrder.at(-1))),
      ])
    ).toEqual([
      ['netpath', 'linux-shell'],
      ['feauxbernetes', 'netpath'],
      ['feauxbernetes', 'netpath'],
      ['linux-shell', 'netpath'],
      ['linux-shell', 'feauxbernetes'],
      ['linux-shell'],
      ['linux-shell', 'feauxbernetes'],
      ['feauxbernetes', 'linux-shell'],
      ['netpath', 'linux-shell'],
    ])

    const outage22 = modules[1]?.outage.runtime
    const outage24 = modules[3]?.outage.runtime
    expect(outage22).toBeDefined()
    expect(outage24).toBeDefined()
    expect(outage24?.fallbackOrder).not.toEqual(outage22?.fallbackOrder)
    expect(outage24?.fault.kind).not.toEqual(outage22?.fault.kind)

    const actOne = outline.kind === 'ok' ? outline.value.acts[0] : undefined
    const actOneCertScenario = actOne?.modules[2]?.lectures[1]?.exercise.runtime?.scenarioId
    const outage29Scenario = modules[8]?.outage.runtime?.scenarioId
    expect(outage29Scenario).toBe('cert-missing-intermediate')
    expect(outage29Scenario).not.toEqual(actOneCertScenario)
    expect(actTwo?.final.runtime?.missionId).toBe('act2-oncall-capstone')
  })
})

describe.each([
  { act: 'Act III', index: 2, moduleCount: 10, exerciseCount: 31 },
  { act: 'Act IV', index: 3, moduleCount: 9, exerciseCount: 28 },
  { act: 'Act V', index: 4, moduleCount: 13, exerciseCount: 40 },
  { act: 'Act VI', index: 5, moduleCount: 7, exerciseCount: 22 },
])('$act in the outline', ({ index, moduleCount, exerciseCount }) => {
  const outline = loadOutline()
  const clusterAct = outline.kind === 'ok' ? outline.value.acts[index] : undefined
  const modules = clusterAct?.modules ?? []
  const final = clusterAct?.final
  const exercises = [...modules.flatMap(exercisesOf), ...(final ? [final] : [])]

  it('gives every module two lectures, each with a written brief, a quiz and a paired practice exercise', () => {
    expect(modules.map((module) => module.lectures.length)).toEqual(
      Array.from({ length: moduleCount }, () => 2)
    )
    expect(
      modules
        .flatMap((module) => module.lectures)
        .filter((lecture) => lecture.brief === undefined || lecture.quiz === undefined)
        .map((lecture) => lecture.id)
    ).toEqual([])
  })

  it('declares a live-telemetry cluster-runner runtime on every exercise and the final, and never lists a browser runtime', () => {
    expect(exercises).toHaveLength(exerciseCount)
    expect(
      exercises
        .filter(
          ({ runtime }) =>
            runtime === undefined ||
            runtime.mode !== 'cluster' ||
            runtime.telemetry !== 'live' ||
            runtime.fallbackOrder.length !== 1 ||
            runtime.fallbackOrder[0] !== 'cluster-runner' ||
            runtime.fallbackOrder.some((kind) => runtimeModeOf(kind) === 'browser')
        )
        .map((exercise) => exercise.id)
    ).toEqual([])
  })

  it('gives every exercise a concrete baseline and injectable fault specification', () => {
    expect(
      exercises
        .filter(
          ({ runtime }) =>
            runtime === undefined ||
            runtime.baseline.parameters === undefined ||
            Object.keys(runtime.baseline.parameters).length === 0 ||
            Object.keys(runtime.fault.parameters).length === 0
        )
        .map((exercise) => exercise.id)
    ).toEqual([])
  })

  it('pairs every lecture with the practice exercise that shares its number', () => {
    expect(
      modules
        .flatMap((module) => module.lectures)
        .filter((lecture) => lecture.exercise.id !== lecture.id.replace('lecture-', 'practice-'))
        .map((lecture) => lecture.id)
    ).toEqual([])
  })
})

describe('an exercise runtime in the outline', () => {
  it('fails, one line each, on a runtime of another mode and on a field the schema does not know', () => {
    expect(
      errorsOf(
        withFirstOutageRuntime({ fallbackOrder: ['feauxbernetes', 'cluster-runner'], gpu: 1 })
      )
    ).toEqual([
      `${FILE}: modules.0.outage.runtime: Unrecognized key: "gpu"`,
      `${FILE}: modules.0.outage.runtime.fallbackOrder.1: "cluster-runner" runs in cluster mode, but this exercise declares mode "browser"`,
    ])
  })

  it('fails when the lab a runtime needs is not named, or is named for a runtime that is not listed', () => {
    expect(errorsOf(withFirstOutageRuntime({ fallbackOrder: ['linux-shell'] }))).toEqual([
      `${FILE}: modules.0.outage.runtime.missionId: must name the terminal mission that "linux-shell" runs`,
    ])
    expect(errorsOf(withFirstOutageRuntime({ scenarioId: 'not-private' }))).toEqual([
      `${FILE}: modules.0.outage.runtime.scenarioId: is only for an exercise whose fallbackOrder lists "netpath"`,
    ])
  })

  it('fails when an exercise declares a mode its module does not run in', () => {
    const clusterRuntime = { mode: 'cluster', fallbackOrder: ['cluster-runner'] }

    expect(
      errorsOf(
        inFirstModule((module) => ({
          ...module,
          lectures: module.lectures.map((lecture, index) =>
            index === 0
              ? {
                  ...lecture,
                  exercise: {
                    ...lecture.exercise,
                    runtime: { ...lecture.exercise.runtime, ...clusterRuntime },
                  },
                }
              : lecture
          ),
          outage: { ...module.outage, runtime: { ...module.outage.runtime, ...clusterRuntime } },
        }))
      )
    ).toEqual([
      `${FILE}: modules.0.lectures.0.exercise.runtime.mode: mode "cluster" does not fit a module that runs in "browser"`,
      `${FILE}: modules.0.outage.runtime.mode: mode "cluster" does not fit a module that runs in "browser"`,
    ])
  })
})
