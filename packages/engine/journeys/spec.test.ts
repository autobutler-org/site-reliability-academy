import { describe, expect, it } from 'vitest'

import {
  allSpecsPicked,
  evaluateSpec,
  findSpecJourney,
  MEASURING_POINT_CATALOG,
  MEASURING_POINTS,
  missedFailures,
  reduceSpec,
  SLI_BASES,
  SLI_BASIS_CATALOG,
  SLI_TYPE_CATALOG,
  SLI_TYPES,
  startSpec,
  type MeasuringPoint,
  type SpecAction,
  type SpecPick,
  type SpecState,
} from '.'
import {
  findJourneyScenario,
  findSliSpecScenario,
  INKWELL_PUBLISH_SLI_SPECS,
  JOURNEY_SCENARIOS,
  SLI_SPEC_SCENARIOS,
} from './scenarios'

const SCENARIO = INKWELL_PUBLISH_SLI_SPECS
const JOURNEY_IDS = ['read-a-page', 'open-the-editor', 'new-post-in-feed', 'earnings-statement']
const ANSWERS: Readonly<Record<string, Required<SpecPick>>> = {
  'read-a-page': { sliType: 'availability', basis: 'request-based', point: 'load-balancer' },
  'open-the-editor': { sliType: 'latency', basis: 'request-based', point: 'client' },
  'new-post-in-feed': { sliType: 'freshness', basis: 'request-based', point: 'server' },
  'earnings-statement': { sliType: 'correctness', basis: 'window-based', point: 'probe' },
}

const play = (state: SpecState, actions: readonly SpecAction[]): SpecState =>
  actions.reduce((current, action) => reduceSpec(SCENARIO, current, action), state)

const pickAll = (picks: Readonly<Record<string, Required<SpecPick>>>): readonly SpecAction[] =>
  Object.entries(picks).flatMap(([journeyId, pick]): SpecAction[] => [
    { type: 'pickType', journeyId, sliType: pick.sliType },
    { type: 'pickBasis', journeyId, basis: pick.basis },
    { type: 'pickPoint', journeyId, point: pick.point },
  ])

describe('the SLI specification registry and its data', () => {
  it('registers Inkwell Publish beside module 3, without adding to module 3’s registry', () => {
    expect(SLI_SPEC_SCENARIOS.map((scenario) => scenario.id)).toEqual(['publish-sli-specs'])
    expect(findSliSpecScenario('publish-sli-specs')).toBe(SCENARIO)
    expect(findSliSpecScenario('notebooks-journeys')).toBeUndefined()
    expect(JOURNEY_SCENARIOS.map((scenario) => scenario.id)).toEqual(['notebooks-journeys'])
    expect(findJourneyScenario('publish-sli-specs')).toBeUndefined()
  })

  it('uses each SLI type and each measuring point as the answer exactly once', () => {
    expect(SCENARIO.journeys.map((journey) => journey.id)).toEqual(JOURNEY_IDS)
    expect(Object.fromEntries(SCENARIO.journeys.map((j) => [j.id, j.answer]))).toEqual(ANSWERS)
    expect(SCENARIO.journeys.map((j) => j.answer.sliType).sort()).toEqual([...SLI_TYPES].sort())
    expect(SCENARIO.journeys.map((j) => j.answer.point).sort()).toEqual(
      [...MEASURING_POINTS].sort()
    )
    expect(new Set(SCENARIO.journeys.map((j) => j.answer.basis))).toEqual(new Set(SLI_BASES))
  })

  it('names every option and failure, with unique failure ids', () => {
    for (const id of SLI_TYPES) expect(SLI_TYPE_CATALOG[id].id).toBe(id)
    for (const id of SLI_BASES) expect(SLI_BASIS_CATALOG[id].id).toBe(id)
    for (const id of MEASURING_POINTS) expect(MEASURING_POINT_CATALOG[id].id).toBe(id)
    const failureIds = SCENARIO.journeys.flatMap((j) => j.failures.map((failure) => failure.id))
    expect(new Set(failureIds).size).toBe(failureIds.length)
    expect(failureIds.filter((id) => JOURNEY_IDS.includes(id))).toEqual([])
    for (const journey of SCENARIO.journeys) {
      expect(journey.failures.length).toBeGreaterThanOrEqual(1)
      for (const failure of journey.failures) {
        expect(failure.explanation.endsWith('.')).toBe(true)
      }
    }
    expect(findSpecJourney(SCENARIO, 'read-a-page')?.title).toBe('A reader opens a published page')
    expect(findSpecJourney(SCENARIO, 'nope')).toBeUndefined()
  })
})

describe('what each measuring point sees', () => {
  it('pins the failures every point misses, journey by journey', () => {
    const misses = Object.fromEntries(
      SCENARIO.journeys.map((journey) => [
        journey.id,
        Object.fromEntries(
          MEASURING_POINTS.map((point) => [point, missedFailures(journey, point)])
        ),
      ])
    )
    expect(misses).toEqual({
      'read-a-page': {
        client: ['no-healthy-upstream', 'long-threads-fail'],
        'load-balancer': [],
        server: ['no-healthy-upstream'],
        probe: ['long-threads-fail'],
      },
      'open-the-editor': {
        client: [],
        'load-balancer': ['heavy-bundle'],
        server: ['heavy-bundle'],
        probe: ['heavy-bundle', 'slow-draft-list'],
      },
      'new-post-in-feed': {
        client: ['stuck-partition', 'monday-backlog'],
        'load-balancer': ['stuck-partition', 'monday-backlog'],
        server: [],
        probe: ['stuck-partition'],
      },
      'earnings-statement': {
        client: ['currency-rounding'],
        'load-balancer': ['currency-rounding'],
        server: ['currency-rounding'],
        probe: [],
      },
    })
  })

  it('makes every wrong measuring point miss a failure the right one sees', () => {
    for (const journey of SCENARIO.journeys) {
      expect(missedFailures(journey, journey.answer.point), journey.id).toEqual([])
      for (const point of MEASURING_POINTS.filter((other) => other !== journey.answer.point)) {
        expect(missedFailures(journey, point).length, `${journey.id} at ${point}`).toBeGreaterThan(
          0
        )
      }
    }
  })

  it('gives every measuring point a failure it misses somewhere in the product', () => {
    const blind = (point: MeasuringPoint) =>
      SCENARIO.journeys.flatMap((journey) => missedFailures(journey, point))
    expect(blind('client')).toContain('no-healthy-upstream')
    expect(blind('load-balancer')).toContain('heavy-bundle')
    expect(blind('server')).toContain('no-healthy-upstream')
    expect(blind('probe')).toContain('stuck-partition')
  })
})

describe('seeded presentation (pinned to seed 1185)', () => {
  it('starts the same way every time for a seed, with nothing picked', () => {
    const state = startSpec(SCENARIO)
    expect(state).toEqual(startSpec(SCENARIO, 1185))
    expect(state.journeyOrder).toEqual([
      'read-a-page',
      'earnings-statement',
      'new-post-in-feed',
      'open-the-editor',
    ])
    expect(state.optionOrder).toMatchSnapshot()
    expect(state.picks).toEqual({})
    expect(allSpecsPicked(SCENARIO, state.picks)).toBe(false)
  })

  it('keeps every option in every menu, whatever the seed', () => {
    for (const seed of [1, 2, 3, 1185, 99999]) {
      const state = startSpec(SCENARIO, seed)
      expect([...state.journeyOrder].sort()).toEqual([...JOURNEY_IDS].sort())
      for (const id of JOURNEY_IDS) {
        expect([...state.optionOrder[id].sliTypes].sort()).toEqual([...SLI_TYPES].sort())
        expect([...state.optionOrder[id].bases].sort()).toEqual([...SLI_BASES].sort())
        expect([...state.optionOrder[id].points].sort()).toEqual([...MEASURING_POINTS].sort())
      }
    }
    expect(startSpec(SCENARIO, 1).optionOrder).not.toEqual(startSpec(SCENARIO, 2).optionOrder)
  })
})

describe('checking a set of specifications', () => {
  it('reaches the goal with the pinned answers', () => {
    const picked = play(startSpec(SCENARIO), pickAll(ANSWERS))
    expect(allSpecsPicked(SCENARIO, picked.picks)).toBe(true)
    expect(picked.goalMet).toBe(false)
    const checked = play(picked, [{ type: 'check' }])
    expect(checked.goalMet).toBe(true)
    expect(checked.checksAttempted).toBe(1)
    expect(checked.lastEvaluation).toMatchObject({
      score: 12,
      maxScore: 12,
      goalMet: true,
      missedFailureIds: [],
    })
    expect(checked.lastEvaluation?.summary).toContain('All 4 journeys')
    for (const journey of checked.lastEvaluation?.journeys ?? []) {
      expect(journey.complete).toBe(true)
      expect(journey.sightings.every((sighting) => sighting.seen)).toBe(true)
    }
  })

  it('measured at the server, page availability misses the load balancer’s own 503s', () => {
    const evaluation = evaluateSpec(SCENARIO, {
      ...ANSWERS,
      'read-a-page': { ...ANSWERS['read-a-page'], point: 'server' },
    })
    expect(evaluation.goalMet).toBe(false)
    expect(evaluation.score).toBe(11)
    expect(evaluation.missedFailureIds).toEqual(['no-healthy-upstream'])
    const page = evaluation.journeys.find((journey) => journey.journeyId === 'read-a-page')
    expect(page?.complete).toBe(false)
    expect(page?.point).toMatchObject({ status: 'wrong', choice: 'server' })
    expect(page?.sightings).toEqual([
      expect.objectContaining({ failureId: 'no-healthy-upstream', seen: false }),
      expect.objectContaining({ failureId: 'long-threads-fail', seen: true }),
    ])
    expect(evaluation.summary).toContain('missed 1 of last month')
  })

  it('explains a wrong type or basis in a sentence, without a missed failure', () => {
    const evaluation = evaluateSpec(SCENARIO, {
      ...ANSWERS,
      'new-post-in-feed': { sliType: 'latency', basis: 'window-based', point: 'server' },
    })
    const feed = evaluation.journeys.find((journey) => journey.journeyId === 'new-post-in-feed')
    expect(feed?.sliType).toEqual({
      status: 'wrong',
      choice: 'latency',
      explanation: findSpecJourney(SCENARIO, 'new-post-in-feed')?.typeNotes.latency,
    })
    expect(feed?.basis).toMatchObject({ status: 'wrong', choice: 'window-based' })
    expect(feed?.score).toBe(1)
    expect(evaluation.missedFailureIds).toEqual([])
    expect(evaluation.summary).toContain('3 of 4 specifications are complete, and 10 of 12')
    expect(evaluation.summary).toContain('Read the note under each choice')
  })

  it('scores missing parts as missing and shows no sightings without a measuring point', () => {
    const evaluation = evaluateSpec(SCENARIO, { 'read-a-page': { sliType: 'availability' } })
    expect(evaluation.score).toBe(1)
    const page = evaluation.journeys.find((journey) => journey.journeyId === 'read-a-page')
    expect(page?.basis).toEqual({ status: 'missing' })
    expect(page?.point).toEqual({ status: 'missing' })
    expect(page?.sightings).toEqual([])
    expect(allSpecsPicked(SCENARIO, { 'read-a-page': { sliType: 'availability' } })).toBe(false)
  })
})

describe('reduceSpec', () => {
  it('ignores unknown journeys and repeated picks, and marks a checked state dirty on change', () => {
    const start = startSpec(SCENARIO)
    expect(
      reduceSpec(SCENARIO, start, { type: 'pickType', journeyId: 'nope', sliType: 'latency' })
    ).toBe(start)
    const once = play(start, [{ type: 'pickPoint', journeyId: 'read-a-page', point: 'server' }])
    expect(once.dirty).toBe(false)
    expect(
      reduceSpec(SCENARIO, once, { type: 'pickPoint', journeyId: 'read-a-page', point: 'server' })
    ).toBe(once)
    const checked = play(once, [{ type: 'check' }])
    expect(checked.goalMet).toBe(false)
    const changed = play(checked, [
      { type: 'pickBasis', journeyId: 'read-a-page', basis: 'request-based' },
    ])
    expect(changed.dirty).toBe(true)
    expect(play(changed, [{ type: 'check' }]).dirty).toBe(false)
  })

  it('keeps the goal once met, and starts over on reset and reseed', () => {
    const met = play(startSpec(SCENARIO), [...pickAll(ANSWERS), { type: 'check' }])
    const undone = play(met, [
      { type: 'pickPoint', journeyId: 'read-a-page', point: 'client' },
      { type: 'check' },
    ])
    expect(undone.lastEvaluation?.goalMet).toBe(false)
    expect(undone.goalMet).toBe(true)
    expect(play(undone, [{ type: 'reset' }])).toEqual(startSpec(SCENARIO, 1185))
    expect(play(undone, [{ type: 'reseed', seed: 7 }])).toEqual(startSpec(SCENARIO, 7))
  })
})
