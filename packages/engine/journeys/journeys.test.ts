import { describe, expect, it } from 'vitest'

import {
  allJourneysPicked,
  CANDIDATE_FLAWS,
  canonicalJourneyOrder,
  evaluateJourneys,
  findJourney,
  FLAW_CATALOG,
  reduceJourneys,
  startJourneys,
  type CandidateFlaw,
} from '.'
import { findJourneyScenario, INKWELL_NOTEBOOKS_JOURNEYS, JOURNEY_SCENARIOS } from './scenarios'

const SCENARIO = INKWELL_NOTEBOOKS_JOURNEYS
const CANONICAL_ORDER = ['write-and-save', 'checkout-subscribe', 'search-notes', 'export-archive']
const GOOD_PICKS: Readonly<Record<string, string>> = {
  'write-and-save': 'save-good',
  'checkout-subscribe': 'checkout-good',
  'search-notes': 'search-good',
  'export-archive': 'export-good',
}

describe('journeys scenario registry and data invariants', () => {
  it('registers the Inkwell Notebooks scenario and finds it by id', () => {
    expect(JOURNEY_SCENARIOS.map((s) => s.id)).toEqual(['notebooks-journeys'])
    expect(findJourneyScenario('notebooks-journeys')).toBe(SCENARIO)
    expect(findJourneyScenario('unknown')).toBeUndefined()
  })

  it('has unique contiguous priorities, one good SLI per journey, and covers every flaw type', () => {
    expect(canonicalJourneyOrder(SCENARIO)).toEqual(CANONICAL_ORDER)
    const seenFlaws = new Set<CandidateFlaw>()

    for (const journey of SCENARIO.journeys) {
      const good = journey.candidates.filter((c) => c.kind === 'good')
      const flawed = journey.candidates.filter((c) => c.kind === 'flawed')
      expect(good).toHaveLength(1)
      expect(flawed.length).toBeGreaterThanOrEqual(3)
      for (const candidate of flawed) {
        seenFlaws.add(candidate.flaw)
        expect(FLAW_CATALOG[candidate.flaw].label.length).toBeGreaterThan(0)
        expect(candidate.explanation.endsWith('.')).toBe(true)
      }
    }

    expect([...seenFlaws].sort()).toEqual([...CANDIDATE_FLAWS].sort())
  })
})

describe('seeded determinism (pinned to seed 301)', () => {
  it('produces identical initial journey and candidate orders for seed 301 and does not start solved', () => {
    const first = startJourneys(SCENARIO, 301)
    const second = startJourneys(SCENARIO, 301)
    expect(first).toEqual(second)
    expect(first.order).not.toEqual(CANONICAL_ORDER)
    expect([...first.order].sort()).toEqual([...CANONICAL_ORDER].sort())

    // Pin the exact shuffled presentation for seed 301 so regressions show up immediately.
    expect(first.order).toMatchInlineSnapshot(`
      [
        "checkout-subscribe",
        "search-notes",
        "export-archive",
        "write-and-save",
      ]
    `)
    expect(first.candidateOrder).toMatchInlineSnapshot(`
      {
        "checkout-subscribe": [
          "checkout-good",
          "checkout-rare",
          "checkout-restarts",
          "checkout-behind-lb",
        ],
        "export-archive": [
          "export-rare",
          "export-good",
          "export-behind-lb",
          "export-average",
        ],
        "search-notes": [
          "search-good",
          "search-average",
          "search-memory",
          "search-rare",
        ],
        "write-and-save": [
          "save-average",
          "save-cpu",
          "save-behind-lb",
          "save-good",
        ],
      }
    `)
  })

  it('never starts in canonical priority order across 100 seeds', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const state = startJourneys(SCENARIO, seed)
      expect(state.order).not.toEqual(CANONICAL_ORDER)
      expect([...state.order].sort()).toEqual([...CANONICAL_ORDER].sort())
    }
  })
})

describe('scoring tempting wrong measurements and reaching the goal', () => {
  it('names every tempting wrong measurement and explains each miss in a sentence', () => {
    // Pick one of each required flaw across the four journeys while keeping the wrong order.
    const wrongPicks: Readonly<Record<string, string>> = {
      'write-and-save': 'save-cpu', // server-side
      'checkout-subscribe': 'checkout-behind-lb', // blind-vantage
      'search-notes': 'search-average', // average-hides-tail
      'export-archive': 'export-rare', // too-rare
    }
    const reversedOrder = [...CANONICAL_ORDER].reverse()
    const result = evaluateJourneys(SCENARIO, reversedOrder, wrongPicks)

    expect(result.goalMet).toBe(false)
    expect(result.orderCorrect).toBe(false)
    expect(result.measurementsCorrect).toBe(false)
    expect(result.orderScore).toBe(0)
    expect(result.measurementScore).toBe(0)
    expect(result.totalScore).toBe(0)
    expect(result.maxScore).toBe(8)
    expect([...result.flawsEncountered].sort()).toEqual([...CANDIDATE_FLAWS].sort())

    // Every misplaced journey gets a directional explanation.
    expect(result.orderFeedback.map((f) => [f.journeyId, f.direction])).toEqual([
      ['export-archive', 'move-down'],
      ['search-notes', 'move-down'],
      ['checkout-subscribe', 'move-up'],
      ['write-and-save', 'move-up'],
    ])
    for (const item of result.orderFeedback) {
      expect(item.explanation).toMatch(/Ranks too (high|low) \(#\d\): .+\.$/)
    }

    // Every single flawed candidate across the whole scenario is scored and explained.
    for (const journey of SCENARIO.journeys) {
      for (const candidate of journey.candidates) {
        if (candidate.kind !== 'flawed') continue
        const single = evaluateJourneys(SCENARIO, CANONICAL_ORDER, {
          ...GOOD_PICKS,
          [journey.id]: candidate.id,
        })
        expect(single.goalMet).toBe(false)
        expect(single.orderCorrect).toBe(true)
        expect(single.measurementsCorrect).toBe(false)
        expect(single.measurementScore).toBe(3)
        expect(single.flawsEncountered).toEqual([candidate.flaw])
        const feedback = single.measurementFeedback.find((f) => f.journeyId === journey.id)
        expect(feedback).toEqual({
          status: 'flawed',
          journeyId: journey.id,
          candidateId: candidate.id,
          flaw: candidate.flaw,
          explanation: candidate.explanation,
        })
      }
    }
  })

  it('handles missing picks without throwing and distinguishes order-only vs measurement-only misses', () => {
    const partial = evaluateJourneys(SCENARIO, CANONICAL_ORDER, {
      'write-and-save': 'save-good',
    })
    expect(partial.goalMet).toBe(false)
    expect(partial.orderCorrect).toBe(true)
    expect(partial.measurementsCorrect).toBe(false)
    expect(partial.measurementScore).toBe(1)
    expect(partial.measurementFeedback.filter((f) => f.status === 'missing')).toHaveLength(3)
    expect(partial.summary).toContain('Your journey ranking is right')

    const orderWrongOnly = evaluateJourneys(
      SCENARIO,
      ['checkout-subscribe', 'write-and-save', 'search-notes', 'export-archive'],
      GOOD_PICKS
    )
    expect(orderWrongOnly.goalMet).toBe(false)
    expect(orderWrongOnly.orderCorrect).toBe(false)
    expect(orderWrongOnly.orderScore).toBe(2)
    expect(orderWrongOnly.measurementsCorrect).toBe(true)
    expect(orderWrongOnly.summary).toContain('All 4 measurements track the customer experience')
  })

  it('reaches the goal state through reducer actions from seed 301', () => {
    let state = startJourneys(SCENARIO, 301)
    expect(allJourneysPicked(SCENARIO, state.picks)).toBe(false)

    // Move write-and-save from index 3 up to index 2 using shiftJourney, then to index 0.
    state = reduceJourneys(SCENARIO, state, {
      type: 'shiftJourney',
      journeyId: 'write-and-save',
      delta: -1,
    })
    expect(state.order[2]).toBe('write-and-save')

    state = reduceJourneys(SCENARIO, state, {
      type: 'moveJourney',
      journeyId: 'write-and-save',
      toIndex: 0,
    })
    expect(state.order).toEqual(CANONICAL_ORDER)

    // Pick a wrong measurement first to verify dirty tracking and re-checking.
    for (const [journeyId, candidateId] of Object.entries({
      ...GOOD_PICKS,
      'write-and-save': 'save-cpu',
    })) {
      state = reduceJourneys(SCENARIO, state, { type: 'pickCandidate', journeyId, candidateId })
    }
    expect(allJourneysPicked(SCENARIO, state.picks)).toBe(true)

    state = reduceJourneys(SCENARIO, state, { type: 'check' })
    expect(state.goalMet).toBe(false)
    expect(state.dirty).toBe(false)
    expect(state.checksAttempted).toBe(1)
    expect(state.lastEvaluation?.flawsEncountered).toEqual(['server-side'])

    // Fix the miss: state becomes dirty until re-checked.
    state = reduceJourneys(SCENARIO, state, {
      type: 'pickCandidate',
      journeyId: 'write-and-save',
      candidateId: 'save-good',
    })
    expect(state.dirty).toBe(true)

    state = reduceJourneys(SCENARIO, state, { type: 'check' })
    expect(state.goalMet).toBe(true)
    expect(state.dirty).toBe(false)
    expect(state.checksAttempted).toBe(2)
    expect(state.lastEvaluation?.totalScore).toBe(8)
    expect(state.lastEvaluation?.maxScore).toBe(8)
    expect(state.lastEvaluation?.summary).toContain('All 4 user journeys are ranked')

    // Reset keeps the same seed; reseed uses the new seed.
    const reset = reduceJourneys(SCENARIO, state, { type: 'reset' })
    expect(reset).toEqual(startJourneys(SCENARIO, 301))

    const reseeded = reduceJourneys(SCENARIO, state, { type: 'reseed', seed: 999 })
    expect(reseeded).toEqual(startJourneys(SCENARIO, 999))
    expect(reseeded.seed).toBe(999)
  })

  it('ignores no-op and invalid reducer actions cleanly', () => {
    const initial = startJourneys(SCENARIO, 301)
    expect(findJourney(SCENARIO, 'missing')).toBeUndefined()
    expect(
      reduceJourneys(SCENARIO, initial, { type: 'moveJourney', journeyId: 'missing', toIndex: 0 })
    ).toBe(initial)
    expect(
      reduceJourneys(SCENARIO, initial, {
        type: 'shiftJourney',
        journeyId: initial.order[0],
        delta: -1,
      })
    ).toBe(initial)
    expect(
      reduceJourneys(SCENARIO, initial, {
        type: 'shiftJourney',
        journeyId: 'missing',
        delta: 1,
      })
    ).toBe(initial)
    expect(
      reduceJourneys(SCENARIO, initial, {
        type: 'pickCandidate',
        journeyId: 'missing',
        candidateId: 'save-good',
      })
    ).toBe(initial)
    expect(
      reduceJourneys(SCENARIO, initial, {
        type: 'pickCandidate',
        journeyId: 'write-and-save',
        candidateId: 'checkout-good',
      })
    ).toBe(initial)
  })
})
