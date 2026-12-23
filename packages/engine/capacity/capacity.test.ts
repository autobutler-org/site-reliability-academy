import { describe, expect, it } from 'vitest'

import {
  checkAnswers,
  checkQuantity,
  computeReferenceSolution,
  DEFAULT_TOLERANCE,
  formatHeadroomPolicy,
  formatPayloadSize,
  formatQuantity,
  formatRetention,
  formatSignificant,
  formatUserCount,
  fromCanonicalValue,
  generateVariant,
  isUnitForDimension,
  isWithinTolerance,
  parseNumericInput,
  pickPreferredUnit,
  reduceCalculator,
  reduceWorkshop,
  SECONDS_PER_DAY,
  startCalculator,
  startWorkshop,
  toCanonicalValue,
  UNITS_BY_DIMENSION,
} from './index'
import {
  CAPACITY_EXERCISES,
  CAPACITY_WORKSHOPS,
  findCapacityExercise,
  findCapacityWorkshop,
  IMAGE_SERVER_EXERCISE,
  IMAGE_SERVER_WORKSHOP,
  PUBSUB_BROKER_EXERCISE,
  TELEMETRY_INGEST_EXERCISE,
  WEEK_25_IMAGE_SERVER_EXERCISE,
} from './scenarios'
import type { CapacityExercise, PartialLearnerAnswers, QuantityId } from './types'

function exactAnswers(exercise: CapacityExercise, seed = exercise.seed): PartialLearnerAnswers {
  const solution = computeReferenceSolution(exercise, seed)
  return Object.fromEntries(
    solution.orderedQuantities.map((quantity) => [
      quantity.id,
      { value: quantity.displayValue, unit: quantity.preferredUnit },
    ])
  )
}

describe('capacity engine — seeded variants and pinned reference answers', () => {
  it('pins the reference solution for Image Server on default seed 401', () => {
    const solution = computeReferenceSolution(IMAGE_SERVER_EXERCISE, 401)
    expect(solution.seed).toBe(401)
    expect(solution.tolerance).toBe(DEFAULT_TOLERANCE)

    const { givens } = solution
    const expectedAvgRps = (givens.dailyUsers * givens.requestsPerUserPerDay) / SECONDS_PER_DAY
    const expectedPeakRps = expectedAvgRps * givens.peakToAverage
    const expectedBandwidth = expectedPeakRps * givens.payloadBytes * 8
    const expectedStorage =
      givens.dailyUsers *
      (givens.writesPerUserPerDay ?? 0) *
      (givens.writePayloadBytes ?? 0) *
      givens.retentionDays *
      givens.replicationFactor
    const expectedInstances =
      Math.ceil(expectedPeakRps / givens.instanceThroughputRps) + givens.headroom.extra

    expect(solution.quantities['peak-rps'].canonicalValue).toBeCloseTo(expectedPeakRps, 6)
    expect(solution.quantities['peak-bandwidth'].canonicalValue).toBeCloseTo(expectedBandwidth, 6)
    expect(solution.quantities.storage.canonicalValue).toBeCloseTo(expectedStorage, 6)
    expect(solution.quantities.instances.canonicalValue).toBe(expectedInstances)
    expect(solution.quantities['peak-rps'].steps.length).toBeGreaterThanOrEqual(3)
    expect(solution.givens.items.length).toBeGreaterThanOrEqual(8)

    expect({
      dailyUsers: givens.dailyUsers,
      requestsPerUserPerDay: givens.requestsPerUserPerDay,
      payloadBytes: givens.payloadBytes,
      peakToAverage: givens.peakToAverage,
      writesPerUserPerDay: givens.writesPerUserPerDay,
      writePayloadBytes: givens.writePayloadBytes,
      replicationFactor: givens.replicationFactor,
      retentionDays: givens.retentionDays,
      instanceThroughputRps: givens.instanceThroughputRps,
      peakRps: solution.quantities['peak-rps'].formatted,
      peakBandwidth: solution.quantities['peak-bandwidth'].formatted,
      storage: solution.quantities.storage.formatted,
      instances: solution.quantities.instances.formatted,
    }).toEqual({
      dailyUsers: 5_000_000,
      requestsPerUserPerDay: 20,
      payloadBytes: 150_000,
      peakToAverage: 3,
      writesPerUserPerDay: 0.5,
      writePayloadBytes: 600_000,
      replicationFactor: 3,
      retentionDays: 365,
      instanceThroughputRps: 2_000,
      peakRps: '3,472 req/s',
      peakBandwidth: '4.17 Gbps',
      storage: '1.64 PB',
      instances: '4 instances',
    })
  })

  it('pins the reference solution for Pub/Sub Broker on default seed 402', () => {
    const solution = computeReferenceSolution(PUBSUB_BROKER_EXERCISE, 402)
    expect({
      dailyUsers: solution.givens.dailyUsers,
      requestsPerUserPerDay: solution.givens.requestsPerUserPerDay,
      fanOut: solution.givens.fanOut,
      payloadBytes: solution.givens.payloadBytes,
      peakToAverage: solution.givens.peakToAverage,
      replicationFactor: solution.givens.replicationFactor,
      retentionDays: solution.givens.retentionDays,
      instanceThroughputRps: solution.givens.instanceThroughputRps,
      peakRps: solution.quantities['peak-rps'].formatted,
      peakBandwidth: solution.quantities['peak-bandwidth'].formatted,
      storage: solution.quantities.storage.formatted,
      instances: solution.quantities.instances.formatted,
    }).toEqual({
      dailyUsers: 1_000_000,
      requestsPerUserPerDay: 50,
      fanOut: 2,
      payloadBytes: 8_000,
      peakToAverage: 5,
      replicationFactor: 3,
      retentionDays: 7,
      instanceThroughputRps: 3_000,
      peakRps: '5,787 req/s',
      peakBandwidth: '370 Mbps',
      storage: '8.4 TB',
      instances: '3 instances',
    })
  })

  it('pins the reference solution for Telemetry Ingest on default seed 403', () => {
    const solution = computeReferenceSolution(TELEMETRY_INGEST_EXERCISE, 403)
    expect({
      dailyUsers: solution.givens.dailyUsers,
      requestsPerUserPerDay: solution.givens.requestsPerUserPerDay,
      payloadBytes: solution.givens.payloadBytes,
      peakToAverage: solution.givens.peakToAverage,
      replicationFactor: solution.givens.replicationFactor,
      retentionDays: solution.givens.retentionDays,
      instanceThroughputRps: solution.givens.instanceThroughputRps,
      peakRps: solution.quantities['peak-rps'].formatted,
      peakBandwidth: solution.quantities['peak-bandwidth'].formatted,
      storage: solution.quantities.storage.formatted,
      instances: solution.quantities.instances.formatted,
    }).toEqual({
      dailyUsers: 500_000,
      requestsPerUserPerDay: 80,
      payloadBytes: 2_500,
      peakToAverage: 3,
      replicationFactor: 3,
      retentionDays: 365,
      instanceThroughputRps: 800,
      peakRps: '1,389 req/s',
      peakBandwidth: '27.8 Mbps',
      storage: '110 TB',
      instances: '4 instances',
    })
  })

  it('produces identical variants for the same seed and varied numbers across seeds', () => {
    for (const exercise of CAPACITY_EXERCISES) {
      const first = generateVariant(exercise, 777)
      const second = generateVariant(exercise, 777)
      expect(first).toEqual(second)

      const signatures = new Set(
        Array.from({ length: 20 }, (_, i) => {
          const variant = generateVariant(exercise, 100 + i)
          return `${variant.dailyUsers}:${variant.requestsPerUserPerDay}:${variant.payloadBytes}:${variant.peakToAverage}:${variant.instanceThroughputRps}`
        })
      )
      expect(signatures.size).toBeGreaterThan(5)
    }
  })

  it('keeps raw instance count outside tolerance on every exercise across 50 seeds', () => {
    for (const exercise of CAPACITY_EXERCISES) {
      for (let seed = 1; seed <= 50; seed++) {
        const solution = computeReferenceSolution(exercise, seed)
        const raw = solution.intermediate.rawInstances
        const total = solution.quantities.instances.canonicalValue
        expect(isWithinTolerance(raw, total, solution.tolerance)).toBe(false)
      }
    }
  })

  it('looks up exercises by id', () => {
    expect(findCapacityExercise('inkwell-image-server')).toBe(IMAGE_SERVER_EXERCISE)
    expect(findCapacityExercise('inkwell-pubsub-broker')).toBe(PUBSUB_BROKER_EXERCISE)
    expect(findCapacityExercise('inkwell-telemetry-ingest')).toBe(TELEMETRY_INGEST_EXERCISE)
    expect(findCapacityExercise('does-not-exist')).toBeUndefined()
  })
})

describe('capacity engine — tolerance edges and equivalent units', () => {
  it('accepts exact lower and upper tolerance boundaries inclusively and rejects just outside', () => {
    const solution = computeReferenceSolution(IMAGE_SERVER_EXERCISE, 401)
    const refRps = solution.quantities['peak-rps'].canonicalValue
    const t = solution.tolerance
    const base = exactAnswers(IMAGE_SERVER_EXERCISE, 401)

    const atLower = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      { ...base, 'peak-rps': { value: refRps * (1 - t), unit: 'req/s' } },
      401
    )
    expect(atLower.results['peak-rps'].status).toBe('correct')
    expect(atLower.allCorrect).toBe(true)

    const atUpper = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      { ...base, 'peak-rps': { value: refRps * (1 + t), unit: 'req/s' } },
      401
    )
    expect(atUpper.results['peak-rps'].status).toBe('correct')
    expect(atUpper.allCorrect).toBe(true)

    const belowLower = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      { ...base, 'peak-rps': { value: refRps * (1 - t - 0.001), unit: 'req/s' } },
      401
    )
    expect(belowLower.results['peak-rps']).toMatchObject({
      status: 'off',
      direction: 'too-low',
    })
    expect(belowLower.allCorrect).toBe(false)

    const aboveUpper = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      { ...base, 'peak-rps': { value: refRps * (1 + t + 0.001), unit: 'req/s' } },
      401
    )
    expect(aboveUpper.results['peak-rps']).toMatchObject({
      status: 'off',
      direction: 'too-high',
    })
    expect(aboveUpper.allCorrect).toBe(false)
  })

  it('accepts back-of-the-envelope shortcuts (100,000 s/day and binary 1,024 units) and alternate units', () => {
    const evaluation = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      {
        'peak-rps': { value: 3, unit: 'kreq/s' },
        'peak-bandwidth': { value: 450, unit: 'MB/s' },
        storage: { value: 1_500, unit: 'TB' },
        instances: { value: 4, unit: 'instances' },
      },
      401
    )
    expect(evaluation.allCorrect).toBe(true)
    expect(evaluation.passedCount).toBe(4)
  })
})

describe('capacity engine — named mistake detection', () => {
  it('detects 1,000x unit slips in both directions', () => {
    const base = exactAnswers(IMAGE_SERVER_EXERCISE, 401)

    const tooLow = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      {
        ...base,
        'peak-bandwidth': { value: 4.17, unit: 'Mbps' },
        storage: { value: 1.64, unit: 'TB' },
      },
      401
    )
    expect(tooLow.results['peak-bandwidth']).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'unit-slip-1000x' },
    })
    expect(tooLow.results.storage).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'unit-slip-1000x' },
    })

    const tooHigh = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      {
        ...base,
        'peak-rps': { value: 3_472, unit: 'kreq/s' },
      },
      401
    )
    expect(tooHigh.results['peak-rps']).toMatchObject({
      status: 'off',
      direction: 'too-high',
      mistake: { kind: 'unit-slip-1000x' },
    })
  })

  it('detects bits vs. bytes errors in both directions on bandwidth', () => {
    const base = exactAnswers(IMAGE_SERVER_EXERCISE, 401)
    const solution = computeReferenceSolution(IMAGE_SERVER_EXERCISE, 401)
    const refGbps = solution.quantities['peak-bandwidth'].displayValue

    const bytesAsBits = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      { ...base, 'peak-bandwidth': { value: refGbps / 8, unit: 'Gbps' } },
      401
    )
    expect(bytesAsBits.results['peak-bandwidth']).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'bits-vs-bytes' },
    })

    const bitsAsBytes = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      { ...base, 'peak-bandwidth': { value: refGbps, unit: 'GB/s' } },
      401
    )
    expect(bitsAsBytes.results['peak-bandwidth']).toMatchObject({
      status: 'off',
      direction: 'too-high',
      mistake: { kind: 'bits-vs-bytes' },
    })
  })

  it('detects average used where peak was asked on RPS, bandwidth, and instances', () => {
    const solution = computeReferenceSolution(IMAGE_SERVER_EXERCISE, 401)
    const base = exactAnswers(IMAGE_SERVER_EXERCISE, 401)

    const avgAttempt = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      {
        ...base,
        'peak-rps': { value: solution.intermediate.avgEffectiveRps, unit: 'req/s' },
        'peak-bandwidth': {
          value: solution.quantities['peak-bandwidth'].displayValue / solution.givens.peakToAverage,
          unit: 'Gbps',
        },
      },
      401
    )
    expect(avgAttempt.results['peak-rps']).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'average-instead-of-peak' },
    })
    expect(avgAttempt.results['peak-bandwidth']).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'average-instead-of-peak' },
    })

    const seedWithDistinctAvgInstances = Array.from({ length: 40 }, (_, i) => i + 1).find((s) => {
      const sol = computeReferenceSolution(IMAGE_SERVER_EXERCISE, s)
      const avgWithHeadroom = sol.intermediate.avgInstances + sol.givens.headroom.extra
      return (
        avgWithHeadroom !== sol.intermediate.rawInstances &&
        !isWithinTolerance(avgWithHeadroom, sol.quantities.instances.canonicalValue, sol.tolerance)
      )
    })
    expect(seedWithDistinctAvgInstances).toBeDefined()
    const sol = computeReferenceSolution(IMAGE_SERVER_EXERCISE, seedWithDistinctAvgInstances!)
    const avgWithHeadroom = sol.intermediate.avgInstances + sol.givens.headroom.extra
    const avgInstancesCheck = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      {
        ...exactAnswers(IMAGE_SERVER_EXERCISE, seedWithDistinctAvgInstances!),
        instances: { value: avgWithHeadroom, unit: 'instances' },
      },
      seedWithDistinctAvgInstances!
    )
    expect(avgInstancesCheck.results.instances).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'average-instead-of-peak' },
    })
  })

  it('detects forgotten headroom on both N+2 and N+1 exercises', () => {
    const imageSol = computeReferenceSolution(IMAGE_SERVER_EXERCISE, 401)
    const imageCheck = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      {
        ...exactAnswers(IMAGE_SERVER_EXERCISE, 401),
        instances: { value: imageSol.intermediate.rawInstances, unit: 'instances' },
      },
      401
    )
    expect(imageCheck.results.instances).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'headroom-forgotten' },
    })

    const pubsubSol = computeReferenceSolution(PUBSUB_BROKER_EXERCISE, 402)
    const pubsubCheck = checkAnswers(
      PUBSUB_BROKER_EXERCISE,
      {
        ...exactAnswers(PUBSUB_BROKER_EXERCISE, 402),
        instances: { value: pubsubSol.intermediate.rawInstances, unit: 'instances' },
      },
      402
    )
    expect(pubsubCheck.results.instances).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'headroom-forgotten' },
    })
  })

  it('detects forgotten replication and forgotten retention on storage', () => {
    const sol = computeReferenceSolution(TELEMETRY_INGEST_EXERCISE, 403)
    const base = exactAnswers(TELEMETRY_INGEST_EXERCISE, 403)

    const noReplication = checkAnswers(
      TELEMETRY_INGEST_EXERCISE,
      {
        ...base,
        storage: {
          value: sol.quantities.storage.displayValue / sol.givens.replicationFactor,
          unit: sol.quantities.storage.preferredUnit,
        },
      },
      403
    )
    expect(noReplication.results.storage).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'replication-forgotten' },
    })

    const noRetention = checkAnswers(
      TELEMETRY_INGEST_EXERCISE,
      {
        ...base,
        storage: {
          value: sol.quantities.storage.displayValue / sol.givens.retentionDays,
          unit: sol.quantities.storage.preferredUnit,
        },
      },
      403
    )
    expect(noRetention.results.storage).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'retention-forgotten' },
    })
  })

  it('detects forgotten fan-out on delivery rate/bandwidth and fan-out misapplied to pub/sub storage', () => {
    const sol = computeReferenceSolution(PUBSUB_BROKER_EXERCISE, 402)
    const base = exactAnswers(PUBSUB_BROKER_EXERCISE, 402)

    const check = checkAnswers(
      PUBSUB_BROKER_EXERCISE,
      {
        ...base,
        'peak-rps': {
          value: sol.quantities['peak-rps'].displayValue / sol.givens.fanOut,
          unit: sol.quantities['peak-rps'].preferredUnit,
        },
        'peak-bandwidth': {
          value: sol.quantities['peak-bandwidth'].displayValue / sol.givens.fanOut,
          unit: sol.quantities['peak-bandwidth'].preferredUnit,
        },
        storage: {
          value: sol.quantities.storage.displayValue * sol.givens.fanOut,
          unit: sol.quantities.storage.preferredUnit,
        },
      },
      402
    )
    expect(check.results['peak-rps']).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'fan-out-forgotten' },
    })
    expect(check.results['peak-bandwidth']).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'fan-out-forgotten' },
    })
    expect(check.results.storage).toMatchObject({
      status: 'off',
      direction: 'too-high',
      mistake: { kind: 'fan-out-applied-to-storage' },
    })
  })

  it('reports generic direction without a named mistake when an error does not match a known pattern', () => {
    const base = exactAnswers(IMAGE_SERVER_EXERCISE, 401)
    const check = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      { ...base, 'peak-rps': { value: 20_000, unit: 'req/s' } },
      401
    )
    expect(check.results['peak-rps']).toMatchObject({
      status: 'off',
      direction: 'too-high',
    })
    if (check.results['peak-rps'].status === 'off') {
      expect(check.results['peak-rps'].mistake).toBeUndefined()
    }
  })
})

describe('capacity engine — validation, unit helpers, and calculator reducer', () => {
  it('flags missing, non-positive, NaN, and wrong-dimension answers as validation errors', () => {
    const evaluation = checkAnswers(
      IMAGE_SERVER_EXERCISE,
      {
        'peak-rps': { value: 0, unit: 'req/s' },
        'peak-bandwidth': { value: -5, unit: 'Gbps' },
        storage: { value: 1.64, unit: 'Gbps' },
      },
      401
    )
    expect(evaluation.hasValidationErrors).toBe(true)
    expect(evaluation.allCorrect).toBe(false)
    expect(evaluation.results['peak-rps'].status).toBe('invalid')
    expect(evaluation.results['peak-bandwidth'].status).toBe('invalid')
    expect(evaluation.results.storage.status).toBe('invalid')
    expect(evaluation.results.instances.status).toBe('missing')
  })

  it('parses numeric inputs and formats units cleanly across scales', () => {
    expect(parseNumericInput('2,780')).toBe(2780)
    expect(parseNumericInput('4.17')).toBe(4.17)
    expect(parseNumericInput('1_500')).toBe(1500)
    expect(parseNumericInput('1e3')).toBe(1000)
    expect(parseNumericInput('')).toBeNull()
    expect(parseNumericInput('abc')).toBeNull()
    expect(parseNumericInput('12 Gbps')).toBeNull()

    expect(UNITS_BY_DIMENSION.bandwidth).toContain('Gbps')
    expect(isUnitForDimension('Gbps', 'bandwidth')).toBe(true)
    expect(isUnitForDimension('Gbps', 'storage')).toBe(false)
    expect(fromCanonicalValue(toCanonicalValue(4.5, 'Gbps'), 'Mbps')).toBeCloseTo(4500, 6)

    expect(pickPreferredUnit('rate', 2_000_000)).toBe('Mreq/s')
    expect(pickPreferredUnit('rate', 500)).toBe('req/s')
    expect(pickPreferredUnit('bandwidth', 2_000_000_000_000)).toBe('Tbps')
    expect(pickPreferredUnit('bandwidth', 500_000)).toBe('kbps')
    expect(pickPreferredUnit('storage', 50_000_000)).toBe('MB')
    expect(pickPreferredUnit('storage', 50_000_000_000)).toBe('GB')
    expect(pickPreferredUnit('instances', 4)).toBe('instances')

    expect(formatQuantity(1, 'instances')).toBe('1 instance')
    expect(formatQuantity(1.5, 'instances')).toBe('1.5 instances')
    expect(formatPayloadSize(500)).toBe('500 B')
    expect(formatPayloadSize(2_500_000)).toBe('2.5 MB')
    expect(formatUserCount(500)).toBe('500')
    expect(formatUserCount(50_000)).toBe('50k')
    expect(formatRetention(1)).toBe('1 day')
    expect(formatRetention(730)).toBe('2 years (730 days)')
    expect(formatSignificant(Number.POSITIVE_INFINITY)).toBe('Infinity')
  })

  it('drives calculator state cleanly through validation, wrong attempt, worked toggle, goal, reset, and reseed', () => {
    let state = startCalculator(IMAGE_SERVER_EXERCISE, 401)
    expect(state.attempts).toBe(0)
    expect(state.goalMet).toBe(false)
    expect(state.showWorkedSolution).toBe(false)

    expect(reduceCalculator(IMAGE_SERVER_EXERCISE, state, { type: 'toggleWorkedSolution' })).toBe(
      state
    )

    state = reduceCalculator(IMAGE_SERVER_EXERCISE, state, { type: 'check' })
    expect(state.attempts).toBe(0)
    expect(state.lastCheck?.hasValidationErrors).toBe(true)

    const wrongInputs: Readonly<Record<QuantityId, string>> = {
      'peak-rps': '1157',
      'peak-bandwidth': '0.52',
      storage: '547',
      instances: '2',
    }
    for (const [id, rawValue] of Object.entries(wrongInputs) as [QuantityId, string][]) {
      state = reduceCalculator(IMAGE_SERVER_EXERCISE, state, {
        type: 'setValue',
        quantityId: id,
        rawValue,
      })
    }
    state = reduceCalculator(IMAGE_SERVER_EXERCISE, state, {
      type: 'setUnit',
      quantityId: 'storage',
      unit: 'TB',
    })
    expect(
      reduceCalculator(IMAGE_SERVER_EXERCISE, state, {
        type: 'setValue',
        quantityId: 'instances',
        rawValue: '2',
      })
    ).toBe(state)
    expect(
      reduceCalculator(IMAGE_SERVER_EXERCISE, state, {
        type: 'setUnit',
        quantityId: 'storage',
        unit: 'TB',
      })
    ).toBe(state)

    state = reduceCalculator(IMAGE_SERVER_EXERCISE, state, { type: 'check' })
    expect(state.attempts).toBe(1)
    expect(state.goalMet).toBe(false)
    expect(state.showWorkedSolution).toBe(false)
    expect(state.lastCheck?.results['peak-rps']).toMatchObject({
      status: 'off',
      mistake: { kind: 'average-instead-of-peak' },
    })
    expect(state.lastCheck?.results['peak-bandwidth']).toMatchObject({
      status: 'off',
      mistake: { kind: 'bits-vs-bytes' },
    })
    expect(state.lastCheck?.results.storage).toMatchObject({
      status: 'off',
      mistake: { kind: 'replication-forgotten' },
    })
    expect(state.lastCheck?.results.instances).toMatchObject({
      status: 'off',
      mistake: { kind: 'headroom-forgotten' },
    })

    state = reduceCalculator(IMAGE_SERVER_EXERCISE, state, { type: 'toggleWorkedSolution' })
    expect(state.showWorkedSolution).toBe(true)
    state = reduceCalculator(IMAGE_SERVER_EXERCISE, state, { type: 'toggleWorkedSolution' })
    expect(state.showWorkedSolution).toBe(false)

    const rightInputs: Readonly<Record<QuantityId, string>> = {
      'peak-rps': '3472',
      'peak-bandwidth': '4.17',
      storage: '1642',
      instances: '4',
    }
    for (const [id, rawValue] of Object.entries(rightInputs) as [QuantityId, string][]) {
      state = reduceCalculator(IMAGE_SERVER_EXERCISE, state, {
        type: 'setValue',
        quantityId: id,
        rawValue,
      })
    }
    state = reduceCalculator(IMAGE_SERVER_EXERCISE, state, { type: 'check' })
    expect(state.attempts).toBe(2)
    expect(state.goalMet).toBe(true)
    expect(state.showWorkedSolution).toBe(true)

    const resetState = reduceCalculator(IMAGE_SERVER_EXERCISE, state, { type: 'reset' })
    expect(resetState.attempts).toBe(0)
    expect(resetState.seed).toBe(401)
    expect(resetState.drafts['peak-rps'].rawValue).toBe('')

    const reseeded = reduceCalculator(IMAGE_SERVER_EXERCISE, state, { type: 'reseed', seed: 999 })
    expect(reseeded.seed).toBe(999)
    expect(reseeded.attempts).toBe(0)
    expect(reseeded.goalMet).toBe(false)
  })
})

describe('capacity engine — week 25 NALSD workshop and zone-loss headroom', () => {
  it('pins the reference solution for week 25 Image Server on default seed 425', () => {
    const solution = computeReferenceSolution(WEEK_25_IMAGE_SERVER_EXERCISE, 425)
    expect(solution.seed).toBe(425)
    expect(solution.tolerance).toBe(DEFAULT_TOLERANCE)
    expect(formatHeadroomPolicy(solution.givens.headroom, solution.givens.failureDomain)).toBe(
      '3-zone (lose 1)'
    )
    expect(solution.quantities.instances.steps).toHaveLength(3)

    const { givens } = solution
    const expectedAvgRps = (givens.dailyUsers * givens.requestsPerUserPerDay) / SECONDS_PER_DAY
    const expectedPeakRps = expectedAvgRps * givens.peakToAverage
    const expectedBandwidth = expectedPeakRps * givens.payloadBytes * 8
    const expectedStorage =
      givens.dailyUsers *
      (givens.writesPerUserPerDay ?? 0) *
      (givens.writePayloadBytes ?? 0) *
      givens.retentionDays *
      givens.replicationFactor
    const rawInstances = Math.ceil(expectedPeakRps / givens.instanceThroughputRps)
    const expectedInstances = Math.ceil(rawInstances / 2) * 3

    expect(solution.quantities['peak-rps'].canonicalValue).toBeCloseTo(expectedPeakRps, 6)
    expect(solution.quantities['peak-bandwidth'].canonicalValue).toBeCloseTo(expectedBandwidth, 6)
    expect(solution.quantities.storage.canonicalValue).toBeCloseTo(expectedStorage, 6)
    expect(solution.quantities.instances.canonicalValue).toBe(expectedInstances)

    expect({
      dailyUsers: givens.dailyUsers,
      requestsPerUserPerDay: givens.requestsPerUserPerDay,
      payloadBytes: givens.payloadBytes,
      peakToAverage: givens.peakToAverage,
      writesPerUserPerDay: givens.writesPerUserPerDay,
      writePayloadBytes: givens.writePayloadBytes,
      replicationFactor: givens.replicationFactor,
      retentionDays: givens.retentionDays,
      instanceThroughputRps: givens.instanceThroughputRps,
      rawInstances: solution.intermediate.rawInstances,
      peakRps: solution.quantities['peak-rps'].formatted,
      storage: solution.quantities.storage.formatted,
      peakBandwidth: solution.quantities['peak-bandwidth'].formatted,
      instances: solution.quantities.instances.formatted,
    }).toEqual({
      dailyUsers: 3_000_000,
      requestsPerUserPerDay: 25,
      payloadBytes: 200_000,
      peakToAverage: 3,
      writesPerUserPerDay: 0.5,
      writePayloadBytes: 800_000,
      replicationFactor: 3,
      retentionDays: 365,
      instanceThroughputRps: 750,
      rawInstances: 4,
      peakRps: '2,604 req/s',
      storage: '1.31 PB',
      peakBandwidth: '4.17 Gbps',
      instances: '6 instances',
    })
  })

  it('produces varied givens on different seeds and keeps raw N outside tolerance across 50 seeds', () => {
    const base = generateVariant(WEEK_25_IMAGE_SERVER_EXERCISE, 425)
    const retry = generateVariant(WEEK_25_IMAGE_SERVER_EXERCISE, 426)
    expect(retry).not.toEqual(base)

    for (let seed = 1; seed <= 50; seed++) {
      const solution = computeReferenceSolution(WEEK_25_IMAGE_SERVER_EXERCISE, seed)
      expect(
        isWithinTolerance(
          solution.intermediate.rawInstances,
          solution.quantities.instances.canonicalValue,
          solution.tolerance
        )
      ).toBe(false)
    }
  })

  it('detects zone-loss headroom forgotten and reads-used-for-storage on single-quantity checks', () => {
    const solution = computeReferenceSolution(WEEK_25_IMAGE_SERVER_EXERCISE, 425)
    const rawOnly = checkQuantity(
      WEEK_25_IMAGE_SERVER_EXERCISE,
      'instances',
      { value: solution.intermediate.rawInstances, unit: 'instances' },
      425
    )
    expect(rawOnly).toMatchObject({
      status: 'off',
      direction: 'too-low',
      mistake: { kind: 'headroom-forgotten' },
    })

    const { givens } = solution
    const readBasedBytes =
      givens.dailyUsers *
      givens.requestsPerUserPerDay *
      givens.payloadBytes *
      givens.retentionDays *
      givens.replicationFactor
    const readsForStorage = checkQuantity(
      WEEK_25_IMAGE_SERVER_EXERCISE,
      'storage',
      { value: readBasedBytes / 1_000_000_000_000_000, unit: 'PB' },
      425
    )
    expect(readsForStorage).toMatchObject({
      status: 'off',
      direction: 'too-high',
      mistake: { kind: 'reads-used-for-storage' },
    })
  })

  it('looks up workshops by id and runs all 7 steps through reduceWorkshop to goalMet', () => {
    expect(CAPACITY_WORKSHOPS).toContain(IMAGE_SERVER_WORKSHOP)
    expect(findCapacityWorkshop('inkwell-media-nalsd')).toBe(IMAGE_SERVER_WORKSHOP)
    expect(findCapacityWorkshop('nope')).toBeUndefined()
    expect(IMAGE_SERVER_WORKSHOP.steps.map((step) => step.id)).toEqual([
      'requirements-and-slos',
      'single-machine-design',
      'size-peak-rps',
      'size-annual-storage',
      'size-peak-bandwidth',
      'size-fleet-headroom',
      'bottleneck-and-cost',
    ])

    let state = startWorkshop(IMAGE_SERVER_WORKSHOP, 425)
    expect(state.currentIndex).toBe(0)
    expect(state.goalMet).toBe(false)

    expect(reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, { type: 'selectStep', index: -1 })).toBe(
      state
    )
    expect(reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, { type: 'selectStep', index: 0 })).toBe(
      state
    )

    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'checkDecision',
      stepId: 'requirements-and-slos',
    })
    expect(state.decisionResults['requirements-and-slos']?.status).toBe('missing')

    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'selectOption',
      stepId: 'requirements-and-slos',
      optionId: 'vague-fast-100',
    })
    expect(
      reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
        type: 'selectOption',
        stepId: 'requirements-and-slos',
        optionId: 'vague-fast-100',
      })
    ).toBe(state)
    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'checkDecision',
      stepId: 'requirements-and-slos',
    })
    expect(state.decisionResults['requirements-and-slos']?.status).toBe('wrong')
    expect(state.completedStepIds).toEqual([])

    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'selectOption',
      stepId: 'requirements-and-slos',
      optionId: 'numeric-slos-and-scale',
    })
    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'checkDecision',
      stepId: 'requirements-and-slos',
    })
    expect(state.decisionResults['requirements-and-slos']?.status).toBe('correct')
    expect(state.completedStepIds).toEqual(['requirements-and-slos'])

    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, { type: 'selectStep', index: 1 })
    expect(state.currentIndex).toBe(1)
    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'selectOption',
      stepId: 'single-machine-design',
      optionId: 'concrete-walls-and-single-domain',
    })
    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'checkDecision',
      stepId: 'single-machine-design',
    })
    expect(state.completedStepIds).toContain('single-machine-design')

    const solution = computeReferenceSolution(WEEK_25_IMAGE_SERVER_EXERCISE, 425)
    expect(
      reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
        type: 'toggleWorkedStep',
        quantityId: 'peak-rps',
      })
    ).toBe(state)

    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'checkQuantity',
      stepId: 'size-peak-rps',
      quantityId: 'peak-rps',
    })
    expect(state.quantityResults['peak-rps']?.status).toBe('missing')
    expect(state.quantityAttempts['peak-rps']).toBe(0)

    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'setQuantityValue',
      quantityId: 'peak-rps',
      rawValue: String(Math.round(solution.intermediate.avgEffectiveRps)),
    })
    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'checkQuantity',
      stepId: 'size-peak-rps',
      quantityId: 'peak-rps',
    })
    expect(state.quantityAttempts['peak-rps']).toBe(1)
    expect(state.quantityResults['peak-rps']).toMatchObject({
      status: 'off',
      mistake: { kind: 'average-instead-of-peak' },
    })

    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'toggleWorkedStep',
      quantityId: 'peak-rps',
    })
    expect(state.showWorkedSteps['peak-rps']).toBe(true)

    for (const step of IMAGE_SERVER_WORKSHOP.steps) {
      if (step.kind !== 'quantity') continue
      const ref = solution.quantities[step.quantityId]
      state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
        type: 'setQuantityUnit',
        quantityId: step.quantityId,
        unit: ref.preferredUnit,
      })
      state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
        type: 'setQuantityValue',
        quantityId: step.quantityId,
        rawValue: String(ref.displayValue),
      })
      state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
        type: 'checkQuantity',
        stepId: step.id,
        quantityId: step.quantityId,
      })
      expect(state.quantityResults[step.quantityId]?.status).toBe('correct')
    }

    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'selectOption',
      stepId: 'bottleneck-and-cost',
      optionId: 'egress-and-storage-tradeoffs',
    })
    state = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'checkDecision',
      stepId: 'bottleneck-and-cost',
    })
    expect(state.goalMet).toBe(true)
    expect(state.completedStepIds).toHaveLength(7)

    const afterResetQty = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'resetStep',
      stepId: 'size-peak-rps',
    })
    expect(afterResetQty.quantityDrafts['peak-rps'].rawValue).toBe('')
    expect(afterResetQty.quantityResults['peak-rps']).toBeUndefined()

    const afterResetDecision = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, {
      type: 'resetStep',
      stepId: 'requirements-and-slos',
    })
    expect(afterResetDecision.decisionSelections['requirements-and-slos']).toBeUndefined()
    expect(afterResetDecision.decisionResults['requirements-and-slos']).toBeUndefined()

    const reseeded = reduceWorkshop(IMAGE_SERVER_WORKSHOP, state, { type: 'reseed', seed: 900 })
    expect(reseeded.seed).toBe(900)
    expect(reseeded.completedStepIds).toEqual([])
    expect(reseeded.goalMet).toBe(false)
  })
})
