import type { Line } from '../decision/types'

export type Dimension = 'rate' | 'bandwidth' | 'storage' | 'instances'

export type RateUnit = 'req/s' | 'kreq/s' | 'Mreq/s'
export type BandwidthUnit = 'kbps' | 'Mbps' | 'Gbps' | 'Tbps' | 'KB/s' | 'MB/s' | 'GB/s'
export type StorageUnit = 'MB' | 'GB' | 'TB' | 'PB'
export type InstanceUnit = 'instances'
export type CapacityUnit = RateUnit | BandwidthUnit | StorageUnit | InstanceUnit

export type QuantityId = 'peak-rps' | 'peak-bandwidth' | 'storage' | 'instances'

export type ExerciseModelKind = 'image-server' | 'pubsub' | 'request-log'

export interface HeadroomPolicy {
  readonly kind: 'n-plus'
  readonly extra: 1 | 2
}

export interface VariantPool {
  readonly options: readonly number[]
  readonly assumption: string
}

export interface CapacityExerciseGivensSpec {
  readonly dailyUsers: VariantPool
  readonly requestsPerUserPerDay: VariantPool
  readonly payloadBytes: VariantPool
  readonly peakToAverage: VariantPool
  readonly fanOut?: VariantPool
  readonly writesPerUserPerDay?: VariantPool
  readonly writePayloadBytes?: VariantPool
  readonly replicationFactor: VariantPool
  readonly retentionDays: VariantPool
  readonly instanceCapacityCandidates: readonly number[]
  readonly instanceCapacityAssumption: string
}

export interface QuantitySpec {
  readonly id: QuantityId
  readonly label: string
  readonly hint: string
  readonly dimension: Dimension
}

export interface CapacityExercise {
  readonly id: string
  readonly title: string
  readonly product: string
  readonly summary: string
  readonly prompt: string
  readonly briefing: readonly Line[]
  readonly modelKind: ExerciseModelKind
  readonly seed: number
  readonly tolerance: number
  readonly headroom: HeadroomPolicy
  readonly givens: CapacityExerciseGivensSpec
  readonly quantities: readonly QuantitySpec[]
}

export interface GivenItem {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly assumption: string
}

export interface ExerciseGivens {
  readonly dailyUsers: number
  readonly requestsPerUserPerDay: number
  readonly payloadBytes: number
  readonly peakToAverage: number
  readonly fanOut: number
  readonly writesPerUserPerDay: number | null
  readonly writePayloadBytes: number | null
  readonly replicationFactor: number
  readonly retentionDays: number
  readonly instanceThroughputRps: number
  readonly headroom: HeadroomPolicy
  readonly items: readonly GivenItem[]
}

export interface WorkedStep {
  readonly label: string
  readonly formula: string
  readonly result: string
}

export interface ReferenceQuantity {
  readonly id: QuantityId
  readonly label: string
  readonly dimension: Dimension
  readonly canonicalValue: number
  readonly preferredUnit: CapacityUnit
  readonly displayValue: number
  readonly formatted: string
  readonly minAcceptable: number
  readonly maxAcceptable: number
  readonly steps: readonly WorkedStep[]
}

export interface IntermediateValues {
  readonly avgBaseRps: number
  readonly avgEffectiveRps: number
  readonly peakRps: number
  readonly peakBandwidthBps: number
  readonly dailyRawStorageBytes: number
  readonly totalStorageBytes: number
  readonly rawInstances: number
  readonly avgInstances: number
}

export interface ReferenceSolution {
  readonly exerciseId: string
  readonly seed: number
  readonly tolerance: number
  readonly givens: ExerciseGivens
  readonly quantities: Readonly<Record<QuantityId, ReferenceQuantity>>
  readonly orderedQuantities: readonly ReferenceQuantity[]
  readonly intermediate: IntermediateValues
}

export interface LearnerAnswer {
  readonly value: number
  readonly unit: CapacityUnit
}

export type PartialLearnerAnswers = Readonly<Partial<Record<QuantityId, LearnerAnswer>>>

export type MistakeKind =
  | 'unit-slip-1000x'
  | 'bits-vs-bytes'
  | 'average-instead-of-peak'
  | 'headroom-forgotten'
  | 'replication-forgotten'
  | 'retention-forgotten'
  | 'fan-out-forgotten'
  | 'fan-out-applied-to-storage'

export interface DetectedMistake {
  readonly kind: MistakeKind
  readonly title: string
  readonly explanation: string
}

export type QuantityCheckResult =
  | {
      readonly status: 'missing'
      readonly quantityId: QuantityId
      readonly message: string
    }
  | {
      readonly status: 'invalid'
      readonly quantityId: QuantityId
      readonly message: string
    }
  | {
      readonly status: 'correct'
      readonly quantityId: QuantityId
      readonly submittedCanonical: number
      readonly submittedFormatted: string
      readonly ratio: number
      readonly message: string
    }
  | {
      readonly status: 'off'
      readonly quantityId: QuantityId
      readonly direction: 'too-low' | 'too-high'
      readonly submittedCanonical: number
      readonly submittedFormatted: string
      readonly ratio: number
      readonly mistake?: DetectedMistake
      readonly message: string
    }

export interface CheckEvaluation {
  readonly exerciseId: string
  readonly seed: number
  readonly allCorrect: boolean
  readonly hasValidationErrors: boolean
  readonly passedCount: number
  readonly totalCount: number
  readonly results: Readonly<Record<QuantityId, QuantityCheckResult>>
  readonly orderedResults: readonly QuantityCheckResult[]
  readonly summary: string
}

export interface QuantityDraft {
  readonly rawValue: string
  readonly unit: CapacityUnit
}

export type CalculatorDrafts = Readonly<Record<QuantityId, QuantityDraft>>

export interface CalculatorState {
  readonly exerciseId: string
  readonly seed: number
  readonly drafts: CalculatorDrafts
  readonly attempts: number
  readonly lastCheck?: CheckEvaluation
  readonly goalMet: boolean
  readonly showWorkedSolution: boolean
}

export type CalculatorAction =
  | { readonly type: 'setValue'; readonly quantityId: QuantityId; readonly rawValue: string }
  | { readonly type: 'setUnit'; readonly quantityId: QuantityId; readonly unit: CapacityUnit }
  | { readonly type: 'check' }
  | { readonly type: 'toggleWorkedSolution' }
  | { readonly type: 'reset' }
  | { readonly type: 'reseed'; readonly seed: number }
