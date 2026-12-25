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

describe('Act II (modules 2.1–2.4) in the outline', () => {
  const outline = loadOutline()
  const actTwoModules = outline.kind === 'ok' ? (outline.value.acts[1]?.modules ?? []) : []
  const playable = actTwoModules.slice(0, 4)
  const remaining = actTwoModules.slice(4)

  it('gives modules 2.1–2.4 lectures, each with a written brief, a quiz and a paired practice exercise', () => {
    expect(playable.map((module) => module.lectures.length)).toEqual([2, 2, 2, 2])
    expect(
      playable
        .flatMap((module) => module.lectures)
        .filter((lecture) => lecture.brief === undefined || lecture.quiz === undefined)
        .map((lecture) => lecture.id)
    ).toEqual([])
    expect(remaining.map((module) => module.lectures.length)).toEqual([0, 0, 0, 0, 0])
  })

  it('declares a simulated-telemetry browser runtime on every 2.1–2.4 exercise, and never v86-linux', () => {
    const exercises = playable.flatMap(exercisesOf)

    expect(exercises).toHaveLength(12)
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

  it('binds modules 2.1–2.4 to existing browser labs and makes 2.4 a real rematch of 2.2', () => {
    expect(
      playable.map((module) => [
        ...new Set(exercisesOf(module).map((exercise) => exercise.runtime?.fallbackOrder.at(-1))),
      ])
    ).toEqual([
      ['netpath', 'linux-shell'],
      ['feauxbernetes', 'netpath'],
      ['feauxbernetes', 'netpath'],
      ['linux-shell', 'netpath'],
    ])

    const outage22 = playable[1]?.outage.runtime
    const outage24 = playable[3]?.outage.runtime
    expect(outage22).toBeDefined()
    expect(outage24).toBeDefined()
    expect(outage24?.fallbackOrder).not.toEqual(outage22?.fallbackOrder)
    expect(outage24?.fault.kind).not.toEqual(outage22?.fault.kind)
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
