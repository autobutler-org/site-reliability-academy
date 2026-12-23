import { hash01 } from '../telemetry/rng'
import type {
  CapacityExercise,
  CapacityUnit,
  CheckEvaluation,
  DetectedMistake,
  ExerciseGivens,
  FailureDomainPolicy,
  GivenItem,
  HeadroomPolicy,
  IntermediateValues,
  LearnerAnswer,
  MistakeKind,
  PartialLearnerAnswers,
  QuantityCheckResult,
  QuantityId,
  QuantitySpec,
  ReferenceQuantity,
  ReferenceSolution,
  WorkedStep,
} from './types'
import {
  formatPayloadSize,
  formatQuantity,
  formatRetention,
  formatSignificant,
  formatUserCount,
  fromCanonicalValue,
  isUnitForDimension,
  pickPreferredUnit,
  toCanonicalValue,
} from './units'

export const SECONDS_PER_DAY = 86_400
export const DEFAULT_TOLERANCE = 0.3

export const QUANTITY_IDS: readonly QuantityId[] = [
  'peak-rps',
  'peak-bandwidth',
  'storage',
  'instances',
]

export const MISTAKE_KINDS: readonly MistakeKind[] = [
  'unit-slip-1000x',
  'bits-vs-bytes',
  'average-instead-of-peak',
  'headroom-forgotten',
  'replication-forgotten',
  'retention-forgotten',
  'fan-out-forgotten',
  'fan-out-applied-to-storage',
  'reads-used-for-storage',
]

const BOUNDARY_EPSILON = 1e-9

function pickOption(options: readonly number[], key: string): number {
  const index = Math.floor(hash01(key) * options.length)
  return options[Math.min(options.length - 1, index)]
}

export function formatHeadroomPolicy(
  headroom: HeadroomPolicy,
  failureDomain?: FailureDomainPolicy
): string {
  if (failureDomain) return `${failureDomain.zones}-zone (lose 1)`
  return `N+${headroom.extra}`
}

function totalInstancesWithHeadroom(
  rawInstances: number,
  headroom: HeadroomPolicy,
  failureDomain?: FailureDomainPolicy
): number {
  if (failureDomain) {
    const perZone = Math.ceil(rawInstances / (failureDomain.zones - 1))
    return perZone * failureDomain.zones
  }
  return rawInstances + headroom.extra
}

function headroomAssumption(headroom: HeadroomPolicy, failureDomain?: FailureDomainPolicy): string {
  if (failureDomain) {
    return `Spread evenly across ${failureDomain.zones} availability zones so losing one entire zone leaves the remaining ${failureDomain.zones - 1} zones carrying 100% of peak traffic.`
  }
  return headroom.extra === 1
    ? 'Tolerate one lost instance during peak without overloading the fleet.'
    : 'Tolerate one planned maintenance drain plus one unexpected failure at peak.'
}

function selectInstanceCapacity(exercise: CapacityExercise, seed: number, peakRps: number): number {
  const candidates = exercise.givens.instanceCapacityCandidates
  const minRaw = 2
  const maxRaw = exercise.failureDomain ? 6 : exercise.headroom.extra === 1 ? 2 : 4
  const qualifying = candidates.filter((capacity) => {
    const raw = Math.ceil(peakRps / capacity)
    return raw >= minRaw && raw <= maxRaw
  })
  const pool = qualifying.length > 0 ? qualifying : candidates
  return pickOption(pool, `${exercise.id}:${seed}:instanceCapacity`)
}

function buildGivenItems(
  exercise: CapacityExercise,
  values: Omit<ExerciseGivens, 'items'>
): readonly GivenItem[] {
  const spec = exercise.givens
  const baseItems: readonly GivenItem[] = [
    {
      id: 'dailyUsers',
      label:
        exercise.modelKind === 'pubsub' ? 'Daily active producers' : 'Daily active users (DAU)',
      value: `${formatUserCount(values.dailyUsers)} / day`,
      assumption: spec.dailyUsers.assumption,
    },
    {
      id: 'requestsPerUserPerDay',
      label:
        exercise.modelKind === 'image-server'
          ? 'Image views per user per day'
          : exercise.modelKind === 'pubsub'
            ? 'Published events per producer per day'
            : 'Logged requests per user per day',
      value: `${formatSignificant(values.requestsPerUserPerDay)} / user / day`,
      assumption: spec.requestsPerUserPerDay.assumption,
    },
    ...(exercise.modelKind === 'pubsub' && spec.fanOut
      ? [
          {
            id: 'fanOut',
            label: 'Average subscriber fan-out',
            value: `${formatSignificant(values.fanOut)}× subscribers / event`,
            assumption: spec.fanOut.assumption,
          },
        ]
      : []),
    {
      id: 'payloadBytes',
      label:
        exercise.modelKind === 'image-server'
          ? 'Average served image size'
          : exercise.modelKind === 'pubsub'
            ? 'Average event payload size'
            : 'Average structured log entry size',
      value: formatPayloadSize(values.payloadBytes),
      assumption: spec.payloadBytes.assumption,
    },
    {
      id: 'peakToAverage',
      label: 'Peak-to-average traffic ratio',
      value: `${formatSignificant(values.peakToAverage)}×`,
      assumption: spec.peakToAverage.assumption,
    },
    ...(values.writesPerUserPerDay !== null &&
    values.writePayloadBytes !== null &&
    spec.writesPerUserPerDay &&
    spec.writePayloadBytes
      ? [
          {
            id: 'writesPerUserPerDay',
            label: 'New image uploads per user per day',
            value: `${formatSignificant(values.writesPerUserPerDay)} / user / day`,
            assumption: spec.writesPerUserPerDay.assumption,
          },
          {
            id: 'writePayloadBytes',
            label: 'Stored size per uploaded image',
            value: formatPayloadSize(values.writePayloadBytes),
            assumption: spec.writePayloadBytes.assumption,
          },
        ]
      : []),
    {
      id: 'replicationFactor',
      label: 'Storage replication factor',
      value: `${values.replicationFactor}×`,
      assumption: spec.replicationFactor.assumption,
    },
    {
      id: 'retentionDays',
      label: 'Storage retention window',
      value: formatRetention(values.retentionDays),
      assumption: spec.retentionDays.assumption,
    },
    {
      id: 'instanceThroughputRps',
      label:
        exercise.modelKind === 'pubsub'
          ? 'Throughput per broker instance'
          : exercise.modelKind === 'request-log'
            ? 'Throughput per collector instance'
            : 'Throughput per serving instance',
      value: `${formatSignificant(values.instanceThroughputRps)} req/s`,
      assumption: spec.instanceCapacityAssumption,
    },
    {
      id: 'headroom',
      label: 'Required fleet headroom',
      value: formatHeadroomPolicy(values.headroom, values.failureDomain),
      assumption: headroomAssumption(values.headroom, values.failureDomain),
    },
  ]
  return baseItems
}

export function generateVariant(
  exercise: CapacityExercise,
  seed: number = exercise.seed
): ExerciseGivens {
  const spec = exercise.givens
  const dailyUsers = pickOption(spec.dailyUsers.options, `${exercise.id}:${seed}:dailyUsers`)
  const requestsPerUserPerDay = pickOption(
    spec.requestsPerUserPerDay.options,
    `${exercise.id}:${seed}:requestsPerUserPerDay`
  )
  const payloadBytes = pickOption(spec.payloadBytes.options, `${exercise.id}:${seed}:payloadBytes`)
  const peakToAverage = pickOption(
    spec.peakToAverage.options,
    `${exercise.id}:${seed}:peakToAverage`
  )
  const fanOut = spec.fanOut ? pickOption(spec.fanOut.options, `${exercise.id}:${seed}:fanOut`) : 1
  const writesPerUserPerDay = spec.writesPerUserPerDay
    ? pickOption(spec.writesPerUserPerDay.options, `${exercise.id}:${seed}:writesPerUserPerDay`)
    : null
  const writePayloadBytes = spec.writePayloadBytes
    ? pickOption(spec.writePayloadBytes.options, `${exercise.id}:${seed}:writePayloadBytes`)
    : null
  const replicationFactor = pickOption(
    spec.replicationFactor.options,
    `${exercise.id}:${seed}:replicationFactor`
  )
  const retentionDays = pickOption(
    spec.retentionDays.options,
    `${exercise.id}:${seed}:retentionDays`
  )

  const avgEffectiveRps = (dailyUsers * requestsPerUserPerDay * fanOut) / SECONDS_PER_DAY
  const peakRps = avgEffectiveRps * peakToAverage
  const instanceThroughputRps = selectInstanceCapacity(exercise, seed, peakRps)

  const core = {
    dailyUsers,
    requestsPerUserPerDay,
    payloadBytes,
    peakToAverage,
    fanOut,
    writesPerUserPerDay,
    writePayloadBytes,
    replicationFactor,
    retentionDays,
    instanceThroughputRps,
    headroom: exercise.headroom,
    ...(exercise.failureDomain ? { failureDomain: exercise.failureDomain } : {}),
  }

  return {
    ...core,
    items: buildGivenItems(exercise, core),
  }
}

function buildPeakRpsSteps(
  exercise: CapacityExercise,
  givens: ExerciseGivens,
  intermediate: IntermediateValues
): readonly WorkedStep[] {
  const dailyBaseRequests = givens.dailyUsers * givens.requestsPerUserPerDay
  const baseSteps: readonly WorkedStep[] = [
    {
      label: exercise.modelKind === 'pubsub' ? 'Daily published events' : 'Daily requests',
      formula: `${formatUserCount(givens.dailyUsers)} × ${formatSignificant(givens.requestsPerUserPerDay)} / day`,
      result: `${dailyBaseRequests.toLocaleString('en-US')} / day`,
    },
    ...(exercise.modelKind === 'pubsub'
      ? [
          {
            label: 'Daily subscriber deliveries (with fan-out)',
            formula: `${dailyBaseRequests.toLocaleString('en-US')} × ${formatSignificant(givens.fanOut)} subscribers`,
            result: `${(dailyBaseRequests * givens.fanOut).toLocaleString('en-US')} deliveries / day`,
          },
        ]
      : []),
    {
      label: 'Average rate per second',
      formula: `${(dailyBaseRequests * givens.fanOut).toLocaleString('en-US')} ÷ ${SECONDS_PER_DAY.toLocaleString('en-US')} s/day`,
      result: `${formatSignificant(intermediate.avgEffectiveRps)} req/s`,
    },
    {
      label: 'Apply peak-to-average multiplier',
      formula: `${formatSignificant(intermediate.avgEffectiveRps)} req/s × ${formatSignificant(givens.peakToAverage)}`,
      result: `${formatSignificant(intermediate.peakRps)} req/s`,
    },
  ]
  return baseSteps
}

function buildBandwidthSteps(
  givens: ExerciseGivens,
  intermediate: IntermediateValues,
  preferredUnit: CapacityUnit
): readonly WorkedStep[] {
  const bytesPerSec = intermediate.peakRps * givens.payloadBytes
  const bytesUnit: CapacityUnit = bytesPerSec >= 1_000_000_000 ? 'GB/s' : 'MB/s'
  return [
    {
      label: 'Peak throughput in bytes per second',
      formula: `${formatSignificant(intermediate.peakRps)} req/s × ${formatPayloadSize(givens.payloadBytes)}`,
      result: formatQuantity(bytesPerSec * 8, bytesUnit),
    },
    {
      label: 'Convert bytes to bits (× 8)',
      formula: `${formatQuantity(bytesPerSec * 8, bytesUnit)} × 8 bits/byte`,
      result: formatQuantity(intermediate.peakBandwidthBps, preferredUnit),
    },
  ]
}

function buildStorageSteps(
  exercise: CapacityExercise,
  givens: ExerciseGivens,
  intermediate: IntermediateValues,
  preferredUnit: CapacityUnit
): readonly WorkedStep[] {
  const dailyWrites =
    exercise.modelKind === 'image-server' && givens.writesPerUserPerDay !== null
      ? givens.dailyUsers * givens.writesPerUserPerDay
      : givens.dailyUsers * givens.requestsPerUserPerDay
  const itemPayload =
    exercise.modelKind === 'image-server' && givens.writePayloadBytes !== null
      ? givens.writePayloadBytes
      : givens.payloadBytes
  const dailyUnit = pickPreferredUnit('storage', intermediate.dailyRawStorageBytes)
  const rawRetentionBytes = intermediate.dailyRawStorageBytes * givens.retentionDays
  const rawRetentionUnit = pickPreferredUnit('storage', rawRetentionBytes)

  return [
    {
      label:
        exercise.modelKind === 'image-server'
          ? 'Daily raw uploads written'
          : exercise.modelKind === 'pubsub'
            ? 'Daily raw published bytes (stored once, before fan-out)'
            : 'Daily raw log bytes written',
      formula: `${dailyWrites.toLocaleString('en-US')} / day × ${formatPayloadSize(itemPayload)}`,
      result: `${formatQuantity(intermediate.dailyRawStorageBytes, dailyUnit)} / day`,
    },
    {
      label: `Multiply by ${formatRetention(givens.retentionDays)}`,
      formula: `${formatQuantity(intermediate.dailyRawStorageBytes, dailyUnit)}/day × ${givens.retentionDays} days`,
      result: formatQuantity(rawRetentionBytes, rawRetentionUnit),
    },
    {
      label: `Apply ${givens.replicationFactor}× replication factor`,
      formula: `${formatQuantity(rawRetentionBytes, rawRetentionUnit)} × ${givens.replicationFactor}`,
      result: formatQuantity(intermediate.totalStorageBytes, preferredUnit),
    },
  ]
}

function buildInstancesSteps(
  givens: ExerciseGivens,
  intermediate: IntermediateValues
): readonly WorkedStep[] {
  const totalInstances = totalInstancesWithHeadroom(
    intermediate.rawInstances,
    givens.headroom,
    givens.failureDomain
  )
  const baseStep: WorkedStep = {
    label: 'Minimum instances at peak (N)',
    formula: `ceil(${formatSignificant(intermediate.peakRps)} req/s ÷ ${formatSignificant(givens.instanceThroughputRps)} req/s)`,
    result: `${intermediate.rawInstances} ${intermediate.rawInstances === 1 ? 'instance' : 'instances'}`,
  }
  if (givens.failureDomain) {
    const survivingZones = givens.failureDomain.zones - 1
    const perZone = Math.ceil(intermediate.rawInstances / survivingZones)
    return [
      baseStep,
      {
        label: `Instances per zone so ${survivingZones} surviving zones carry peak`,
        formula: `ceil(${intermediate.rawInstances} ÷ ${survivingZones})`,
        result: `${perZone} ${perZone === 1 ? 'instance' : 'instances'} / zone`,
      },
      {
        label: `Total fleet across ${givens.failureDomain.zones} availability zones`,
        formula: `${perZone} × ${givens.failureDomain.zones}`,
        result: `${totalInstances} instances`,
      },
    ]
  }
  return [
    baseStep,
    {
      label: `Add ${formatHeadroomPolicy(givens.headroom)} headroom`,
      formula: `${intermediate.rawInstances} + ${givens.headroom.extra}`,
      result: `${totalInstances} instances`,
    },
  ]
}

function findSpec(exercise: CapacityExercise, id: QuantityId): QuantitySpec {
  const found = exercise.quantities.find((spec) => spec.id === id)
  if (!found) {
    throw new Error(`Exercise "${exercise.id}" is missing required quantity "${id}"`)
  }
  return found
}

function buildReferenceQuantity(
  spec: QuantitySpec,
  canonicalValue: number,
  tolerance: number,
  steps: readonly WorkedStep[]
): ReferenceQuantity {
  const preferredUnit = pickPreferredUnit(spec.dimension, canonicalValue)
  return {
    id: spec.id,
    label: spec.label,
    dimension: spec.dimension,
    canonicalValue,
    preferredUnit,
    displayValue: fromCanonicalValue(canonicalValue, preferredUnit),
    formatted: formatQuantity(canonicalValue, preferredUnit),
    minAcceptable: canonicalValue * (1 - tolerance),
    maxAcceptable: canonicalValue * (1 + tolerance),
    steps,
  }
}

export function computeReferenceSolution(
  exercise: CapacityExercise,
  seed: number = exercise.seed
): ReferenceSolution {
  const givens = generateVariant(exercise, seed)
  const avgBaseRps = (givens.dailyUsers * givens.requestsPerUserPerDay) / SECONDS_PER_DAY
  const avgEffectiveRps = avgBaseRps * givens.fanOut
  const peakRps = avgEffectiveRps * givens.peakToAverage
  const peakBandwidthBps = peakRps * givens.payloadBytes * 8

  const dailyRawStorageBytes =
    exercise.modelKind === 'image-server' &&
    givens.writesPerUserPerDay !== null &&
    givens.writePayloadBytes !== null
      ? givens.dailyUsers * givens.writesPerUserPerDay * givens.writePayloadBytes
      : givens.dailyUsers * givens.requestsPerUserPerDay * givens.payloadBytes
  const totalStorageBytes = dailyRawStorageBytes * givens.retentionDays * givens.replicationFactor

  const rawInstances = Math.ceil(peakRps / givens.instanceThroughputRps)
  const avgInstances = Math.ceil(avgEffectiveRps / givens.instanceThroughputRps)
  const totalInstances = totalInstancesWithHeadroom(
    rawInstances,
    givens.headroom,
    givens.failureDomain
  )

  const intermediate: IntermediateValues = {
    avgBaseRps,
    avgEffectiveRps,
    peakRps,
    peakBandwidthBps,
    dailyRawStorageBytes,
    totalStorageBytes,
    rawInstances,
    avgInstances,
  }

  const peakRpsQuantity = buildReferenceQuantity(
    findSpec(exercise, 'peak-rps'),
    peakRps,
    exercise.tolerance,
    buildPeakRpsSteps(exercise, givens, intermediate)
  )
  const peakBandwidthQuantity = buildReferenceQuantity(
    findSpec(exercise, 'peak-bandwidth'),
    peakBandwidthBps,
    exercise.tolerance,
    buildBandwidthSteps(givens, intermediate, pickPreferredUnit('bandwidth', peakBandwidthBps))
  )
  const storageQuantity = buildReferenceQuantity(
    findSpec(exercise, 'storage'),
    totalStorageBytes,
    exercise.tolerance,
    buildStorageSteps(
      exercise,
      givens,
      intermediate,
      pickPreferredUnit('storage', totalStorageBytes)
    )
  )
  const instancesQuantity = buildReferenceQuantity(
    findSpec(exercise, 'instances'),
    totalInstances,
    exercise.tolerance,
    buildInstancesSteps(givens, intermediate)
  )

  const quantities: Readonly<Record<QuantityId, ReferenceQuantity>> = {
    'peak-rps': peakRpsQuantity,
    'peak-bandwidth': peakBandwidthQuantity,
    storage: storageQuantity,
    instances: instancesQuantity,
  }
  const orderedQuantities = exercise.quantities.map((spec) => quantities[spec.id])

  return {
    exerciseId: exercise.id,
    seed,
    tolerance: exercise.tolerance,
    givens,
    quantities,
    orderedQuantities,
    intermediate,
  }
}

export function isWithinTolerance(
  submittedCanonical: number,
  referenceCanonical: number,
  tolerance: number
): boolean {
  const eps = referenceCanonical * BOUNDARY_EPSILON
  const min = referenceCanonical * (1 - tolerance) - eps
  const max = referenceCanonical * (1 + tolerance) + eps
  return submittedCanonical >= min && submittedCanonical <= max
}

interface MistakeCandidate {
  readonly mistake: DetectedMistake
  readonly relativeError: number
}

function relativeDistance(submitted: number, target: number): number {
  return Math.abs(submitted - target) / Math.max(target, Number.EPSILON)
}

function detectMistake(
  exercise: CapacityExercise,
  solution: ReferenceSolution,
  quantity: ReferenceQuantity,
  submittedCanonical: number
): DetectedMistake | undefined {
  const { givens, intermediate, tolerance } = solution
  const candidates: MistakeCandidate[] = []

  const consider = (
    expectedWrong: number,
    mistake: DetectedMistake,
    matchTolerance = tolerance
  ) => {
    if (expectedWrong <= 0) return
    const dist = relativeDistance(submittedCanonical, expectedWrong)
    if (dist <= matchTolerance + BOUNDARY_EPSILON) {
      candidates.push({ mistake, relativeError: dist })
    }
  }

  consider(quantity.canonicalValue * 1_000, {
    kind: 'unit-slip-1000x',
    title: '1,000× unit slip (too high)',
    explanation:
      'Your estimate is roughly 1,000× too high — check your SI prefix conversion (for example KB vs. MB, GB vs. TB, or Mbps vs. Gbps).',
  })
  consider(quantity.canonicalValue / 1_000, {
    kind: 'unit-slip-1000x',
    title: '1,000× unit slip (too low)',
    explanation:
      'Your estimate is roughly 1,000× too low — check your SI prefix conversion (for example KB vs. MB, GB vs. TB, or Mbps vs. Gbps).',
  })

  switch (quantity.id) {
    case 'peak-rps': {
      consider(intermediate.avgEffectiveRps, {
        kind: 'average-instead-of-peak',
        title: 'Average used instead of peak',
        explanation: `This matches the average rate rather than peak — multiply by the ${formatSignificant(givens.peakToAverage)}× peak-to-average ratio.`,
      })
      if (exercise.modelKind === 'pubsub' && givens.fanOut > 1) {
        consider(intermediate.avgBaseRps * givens.peakToAverage, {
          kind: 'fan-out-forgotten',
          title: 'Subscriber fan-out forgotten',
          explanation: `This matches the peak publish rate before fan-out — multiply by the ${formatSignificant(givens.fanOut)}× subscriber fan-out to size deliveries.`,
        })
      }
      break
    }

    case 'peak-bandwidth': {
      consider(quantity.canonicalValue / 8, {
        kind: 'bits-vs-bytes',
        title: 'Bits vs. bytes (8× too low)',
        explanation:
          'Your estimate is roughly 8× too low — it looks like a byte/second number entered in bits/second. Multiply bytes by 8 to get bits (or choose a B/s unit).',
      })
      consider(quantity.canonicalValue * 8, {
        kind: 'bits-vs-bytes',
        title: 'Bits vs. bytes (8× too high)',
        explanation:
          'Your estimate is roughly 8× too high — it looks like a bits/second number entered in bytes/second, or multiplied by 8 twice.',
      })
      consider(quantity.canonicalValue / givens.peakToAverage, {
        kind: 'average-instead-of-peak',
        title: 'Average used instead of peak',
        explanation: `This matches average bandwidth rather than peak — multiply by the ${formatSignificant(givens.peakToAverage)}× peak-to-average ratio.`,
      })
      if (exercise.modelKind === 'pubsub' && givens.fanOut > 1) {
        consider(quantity.canonicalValue / givens.fanOut, {
          kind: 'fan-out-forgotten',
          title: 'Subscriber fan-out forgotten',
          explanation: `This matches ingress publish bandwidth rather than outbound delivery bandwidth — multiply by the ${formatSignificant(givens.fanOut)}× subscriber fan-out.`,
        })
      }
      break
    }

    case 'storage': {
      if (givens.replicationFactor > 1) {
        consider(quantity.canonicalValue / givens.replicationFactor, {
          kind: 'replication-forgotten',
          title: 'Replication factor forgotten',
          explanation: `This matches single-copy raw storage — multiply by the ${givens.replicationFactor}× replication factor.`,
        })
      }
      if (givens.retentionDays > 1) {
        consider(quantity.canonicalValue / givens.retentionDays, {
          kind: 'retention-forgotten',
          title: 'Retention window forgotten',
          explanation: `This matches a single day of storage — multiply by the ${formatRetention(givens.retentionDays)} retention window.`,
        })
      }
      if (exercise.modelKind === 'pubsub' && givens.fanOut > 1) {
        consider(quantity.canonicalValue * givens.fanOut, {
          kind: 'fan-out-applied-to-storage',
          title: 'Fan-out applied to storage',
          explanation: `The broker stores each published event once (replicated ${givens.replicationFactor}×), not once per subscriber — do not multiply log storage by the ${formatSignificant(givens.fanOut)}× fan-out.`,
        })
      }
      if (exercise.modelKind === 'image-server' && givens.writesPerUserPerDay !== null) {
        const readBasedStorage =
          givens.dailyUsers *
          givens.requestsPerUserPerDay *
          givens.payloadBytes *
          givens.retentionDays *
          givens.replicationFactor
        consider(readBasedStorage, {
          kind: 'reads-used-for-storage',
          title: 'Image views used instead of uploads',
          explanation:
            'Storage grows from new image uploads, not from read views. Multiply daily uploads by stored upload size, retention days, and replication.',
        })
      }
      break
    }

    case 'instances': {
      const headroomDetail = givens.failureDomain
        ? `This matches the raw peak count (${intermediate.rawInstances}) without failure-domain headroom — spread across ${givens.failureDomain.zones} zones with ceil(${intermediate.rawInstances} ÷ ${givens.failureDomain.zones - 1}) per zone so losing one zone still serves full peak.`
        : `This matches the exact peak count (${intermediate.rawInstances}) without ${formatHeadroomPolicy(givens.headroom)} headroom — add ${givens.headroom.extra} ${givens.headroom.extra === 1 ? 'instance' : 'instances'} for failover capacity.`
      consider(
        intermediate.rawInstances,
        {
          kind: 'headroom-forgotten',
          title: 'Headroom forgotten',
          explanation: headroomDetail,
        },
        0.2
      )
      const avgWithHeadroom = totalInstancesWithHeadroom(
        intermediate.avgInstances,
        givens.headroom,
        givens.failureDomain
      )
      if (avgWithHeadroom !== intermediate.rawInstances) {
        consider(
          avgWithHeadroom,
          {
            kind: 'average-instead-of-peak',
            title: 'Average used instead of peak',
            explanation: `This looks sized for average load rather than peak — size instances against peak RPS (${givens.peakToAverage}× average) before adding ${formatHeadroomPolicy(givens.headroom, givens.failureDomain)} headroom.`,
          },
          0.2
        )
      }
      break
    }

    default:
      return quantity.id satisfies never
  }

  if (candidates.length === 0) return undefined
  candidates.sort((a, b) => a.relativeError - b.relativeError)
  return candidates[0].mistake
}

function checkSingleQuantity(
  exercise: CapacityExercise,
  solution: ReferenceSolution,
  quantity: ReferenceQuantity,
  answer: LearnerAnswer | undefined
): QuantityCheckResult {
  if (answer === undefined) {
    return {
      status: 'missing',
      quantityId: quantity.id,
      message: `Enter an estimate for ${quantity.label.toLowerCase()}.`,
    }
  }
  if (!Number.isFinite(answer.value) || answer.value <= 0) {
    return {
      status: 'invalid',
      quantityId: quantity.id,
      message: 'Enter a positive number greater than zero.',
    }
  }
  if (!isUnitForDimension(answer.unit, quantity.dimension)) {
    return {
      status: 'invalid',
      quantityId: quantity.id,
      message: `Unit "${answer.unit}" does not match ${quantity.label.toLowerCase()}.`,
    }
  }

  const submittedCanonical = toCanonicalValue(answer.value, answer.unit)
  const submittedFormatted = formatQuantity(submittedCanonical, answer.unit)
  const ratio = submittedCanonical / quantity.canonicalValue

  if (isWithinTolerance(submittedCanonical, quantity.canonicalValue, solution.tolerance)) {
    return {
      status: 'correct',
      quantityId: quantity.id,
      submittedCanonical,
      submittedFormatted,
      ratio,
      message: `Within ±${Math.round(solution.tolerance * 100)}% tolerance.`,
    }
  }

  const direction = submittedCanonical < quantity.canonicalValue ? 'too-low' : 'too-high'
  const mistake = detectMistake(exercise, solution, quantity, submittedCanonical)
  const directionLabel = direction === 'too-low' ? 'Too low' : 'Too high'
  const message = mistake
    ? `${directionLabel}. ${mistake.title}: ${mistake.explanation}`
    : `${directionLabel}: outside the ±${Math.round(solution.tolerance * 100)}% range around the reference calculation.`

  return {
    status: 'off',
    quantityId: quantity.id,
    direction,
    submittedCanonical,
    submittedFormatted,
    ratio,
    ...(mistake ? { mistake } : {}),
    message,
  }
}

export function checkQuantity(
  exercise: CapacityExercise,
  quantityId: QuantityId,
  answer: LearnerAnswer | undefined,
  seed: number = exercise.seed
): QuantityCheckResult {
  const solution = computeReferenceSolution(exercise, seed)
  return checkSingleQuantity(exercise, solution, solution.quantities[quantityId], answer)
}

export function checkAnswers(
  exercise: CapacityExercise,
  answers: PartialLearnerAnswers,
  seed: number = exercise.seed
): CheckEvaluation {
  const solution = computeReferenceSolution(exercise, seed)
  const results: Readonly<Record<QuantityId, QuantityCheckResult>> = {
    'peak-rps': checkSingleQuantity(
      exercise,
      solution,
      solution.quantities['peak-rps'],
      answers['peak-rps']
    ),
    'peak-bandwidth': checkSingleQuantity(
      exercise,
      solution,
      solution.quantities['peak-bandwidth'],
      answers['peak-bandwidth']
    ),
    storage: checkSingleQuantity(exercise, solution, solution.quantities.storage, answers.storage),
    instances: checkSingleQuantity(
      exercise,
      solution,
      solution.quantities.instances,
      answers.instances
    ),
  }
  const orderedResults = exercise.quantities.map((spec) => results[spec.id])

  const passedCount = orderedResults.filter((result) => result.status === 'correct').length
  const totalCount = orderedResults.length
  const hasValidationErrors = orderedResults.some(
    (result) => result.status === 'missing' || result.status === 'invalid'
  )
  const allCorrect = passedCount === totalCount

  const summary = allCorrect
    ? `Goal met: all ${totalCount} estimates are within ±${Math.round(solution.tolerance * 100)}% of the reference calculation.`
    : hasValidationErrors
      ? 'Enter a valid positive number for every quantity before checking.'
      : `${passedCount} of ${totalCount} estimates within tolerance. Adjust the flagged quantities and check again.`

  return {
    exerciseId: exercise.id,
    seed,
    allCorrect,
    hasValidationErrors,
    passedCount,
    totalCount,
    results,
    orderedResults,
    summary,
  }
}
