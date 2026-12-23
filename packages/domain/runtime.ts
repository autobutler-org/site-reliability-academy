import { z } from 'zod'

import type { ApiError } from './contract/error'
import type { AttemptId, ExerciseId, Seed } from './contract/ids'
import type { Symptom } from './contract/runner'
import {
  TelemetryModeSchema,
  type Fault,
  type RunsIn,
  type RuntimeRequirements,
  type TelemetryMode,
} from './contract/scenario'
import { assertNever } from './exhaustive'
import { parseWith } from './parse'
import { err, ok, type Result } from './result'

export const RuntimeModeSchema = z.enum(['browser', 'cluster'])
export type RuntimeMode = z.infer<typeof RuntimeModeSchema>

export const RuntimeCapabilitySchema = z.enum([
  'feauxbernetes',
  'linux-shell',
  'v86-linux',
  'browser-k8s',
  'netpath',
  'cluster-runner',
  'telemetry',
])
export type RuntimeCapability = z.infer<typeof RuntimeCapabilitySchema>

export const RuntimeKindSchema = z.enum([
  'feauxbernetes',
  'linux-shell',
  'v86-linux',
  'browser-k8s',
  'netpath',
  'cluster-runner',
])
export type RuntimeKind = z.infer<typeof RuntimeKindSchema>

export const LabRuntimeSpecSchema = z
  .object({
    requiredCapabilities: z.array(RuntimeCapabilitySchema).readonly(),
    memoryBudgetMb: z.int().positive(),
    telemetry: TelemetryModeSchema,
    fallbackOrder: z.array(RuntimeKindSchema).min(1).readonly(),
  })
  .readonly()
export type LabRuntimeSpec = z.infer<typeof LabRuntimeSpecSchema>

export const parseRuntimeMode = parseWith(RuntimeModeSchema)
export const parseRuntimeCapability = parseWith(RuntimeCapabilitySchema)
export const parseRuntimeKind = parseWith(RuntimeKindSchema)
export const parseLabRuntimeSpec = parseWith(LabRuntimeSpecSchema)

export type SkippedRuntime = {
  readonly runtime: RuntimeKind
  readonly mode: RuntimeMode
  readonly missingCapabilities: readonly RuntimeCapability[]
  readonly telemetryUnsupported: boolean
}

export type SelectedRuntime = {
  readonly runtime: RuntimeKind
  readonly mode: RuntimeMode
  readonly memoryBudgetMb: number
  readonly telemetry: TelemetryMode
  readonly usedFallback: boolean
  readonly skipped: readonly SkippedRuntime[]
}

export type RuntimeSelectionError =
  | { readonly kind: 'no_runtime_candidates' }
  | {
      readonly kind: 'no_compatible_runtime'
      readonly attempts: readonly SkippedRuntime[]
    }

export type LabRuntimeError =
  | { readonly code: 'not_started'; readonly message: string }
  | { readonly code: 'already_started'; readonly message: string }
  | {
      readonly code: 'unsupported'
      readonly capability: RuntimeCapability
      readonly message: string
    }
  | { readonly code: 'invalid_config'; readonly message: string }
  | { readonly code: 'operation_failed'; readonly message: string }
  | { readonly code: 'api_error'; readonly error: ApiError }

export type LabStartContext = {
  readonly exerciseId: ExerciseId
  readonly attemptId: AttemptId
  readonly variant: string
  readonly seed: Seed
  readonly spec: LabRuntimeSpec
}

export type LabBaseline = {
  readonly id: string
  readonly description: string
  readonly parameters?: Readonly<Record<string, string>>
}

export type LabSessionStatus = 'ready' | 'running' | 'fault_injected' | 'disposed'

export type LabSessionSnapshot = {
  readonly runtime: RuntimeKind
  readonly mode: RuntimeMode
  readonly status: LabSessionStatus
  readonly summary: string
  readonly details: readonly string[]
}

export type LabSymptomReport = {
  readonly checkedAt: number
  readonly symptoms: readonly Symptom[]
  readonly summary: string
}

export type LabRuntimeAdapter = {
  readonly kind: RuntimeKind
  readonly mode: RuntimeMode
  readonly capabilities: readonly RuntimeCapability[]
  readonly start: (context: LabStartContext) => Promise<Result<LabSessionSnapshot, LabRuntimeError>>
  readonly applyBaseline: (
    baseline: LabBaseline
  ) => Promise<Result<LabSessionSnapshot, LabRuntimeError>>
  readonly injectFault: (fault: Fault) => Promise<Result<LabSessionSnapshot, LabRuntimeError>>
  readonly checkSymptom: (symptomId?: string) => Promise<Result<LabSymptomReport, LabRuntimeError>>
  readonly reset: () => Promise<Result<LabSessionSnapshot, LabRuntimeError>>
  readonly dispose: () => Promise<Result<void, LabRuntimeError>>
}

export const runtimeModeOf = (runtime: RuntimeKind): RuntimeMode => {
  switch (runtime) {
    case 'feauxbernetes':
    case 'linux-shell':
    case 'v86-linux':
    case 'browser-k8s':
    case 'netpath':
      return 'browser'
    case 'cluster-runner':
      return 'cluster'
    default:
      return assertNever(runtime)
  }
}

export const capabilityForRuntime = (runtime: RuntimeKind): RuntimeCapability => {
  switch (runtime) {
    case 'feauxbernetes':
      return 'feauxbernetes'
    case 'linux-shell':
      return 'linux-shell'
    case 'v86-linux':
      return 'v86-linux'
    case 'browser-k8s':
      return 'browser-k8s'
    case 'netpath':
      return 'netpath'
    case 'cluster-runner':
      return 'cluster-runner'
    default:
      return assertNever(runtime)
  }
}

const supportsTelemetry = (mode: RuntimeMode, telemetry: TelemetryMode): boolean => {
  switch (telemetry) {
    case 'none':
    case 'simulated':
      return true
    case 'live':
      return mode === 'cluster'
    default:
      return assertNever(telemetry)
  }
}

const uniqueCapabilities = (
  capabilities: readonly RuntimeCapability[]
): readonly RuntimeCapability[] =>
  capabilities.filter((capability, index) => capabilities.indexOf(capability) === index)

const requiredForCandidate = (
  runtime: RuntimeKind,
  spec: LabRuntimeSpec
): readonly RuntimeCapability[] =>
  uniqueCapabilities([
    capabilityForRuntime(runtime),
    ...spec.requiredCapabilities,
    ...(spec.telemetry === 'none' ? [] : (['telemetry'] as const)),
  ])

const evaluateCandidate = (
  runtime: RuntimeKind,
  spec: LabRuntimeSpec,
  available: ReadonlySet<RuntimeCapability>
): SkippedRuntime | null => {
  const mode = runtimeModeOf(runtime)
  const missingCapabilities = requiredForCandidate(runtime, spec).filter(
    (capability) => !available.has(capability)
  )
  const telemetryUnsupported = !supportsTelemetry(mode, spec.telemetry)
  return missingCapabilities.length === 0 && !telemetryUnsupported
    ? null
    : { runtime, mode, missingCapabilities, telemetryUnsupported }
}

const selectFrom = (
  spec: LabRuntimeSpec,
  available: ReadonlySet<RuntimeCapability>,
  index: number,
  skipped: readonly SkippedRuntime[]
): Result<SelectedRuntime, RuntimeSelectionError> => {
  const candidate = spec.fallbackOrder[index]
  if (candidate === undefined) {
    return err({ kind: 'no_compatible_runtime', attempts: skipped })
  }
  const failure = evaluateCandidate(candidate, spec, available)
  return failure === null
    ? ok({
        runtime: candidate,
        mode: runtimeModeOf(candidate),
        memoryBudgetMb: spec.memoryBudgetMb,
        telemetry: spec.telemetry,
        usedFallback: index > 0,
        skipped,
      })
    : selectFrom(spec, available, index + 1, [...skipped, failure])
}

export const selectRuntime = (
  spec: LabRuntimeSpec,
  availableCapabilities: readonly RuntimeCapability[]
): Result<SelectedRuntime, RuntimeSelectionError> => {
  if (spec.fallbackOrder.length === 0) {
    return err({ kind: 'no_runtime_candidates' })
  }
  return selectFrom(spec, new Set(availableCapabilities), 0, [])
}

export const runtimeSpecForRunsIn = (
  runsIn: RunsIn,
  requirements: RuntimeRequirements
): LabRuntimeSpec => {
  switch (runsIn) {
    case 'browser':
      return {
        requiredCapabilities: [],
        memoryBudgetMb: requirements.memoryBudgetMb,
        telemetry: requirements.telemetry,
        fallbackOrder: ['feauxbernetes'],
      }
    case 'cluster':
      return {
        requiredCapabilities: [],
        memoryBudgetMb: requirements.memoryBudgetMb,
        telemetry: requirements.telemetry,
        fallbackOrder: ['cluster-runner'],
      }
    case 'both':
      return {
        requiredCapabilities: [],
        memoryBudgetMb: requirements.memoryBudgetMb,
        telemetry: requirements.telemetry,
        fallbackOrder: ['browser-k8s', 'feauxbernetes', 'cluster-runner'],
      }
    default:
      return assertNever(runsIn)
  }
}
