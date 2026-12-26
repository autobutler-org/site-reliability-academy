import type { TelemetryMode } from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'
import type {
  LabBaseline,
  LabRuntimeAdapter,
  LabRuntimeError,
  LabRuntimeSpec,
  LabSessionSnapshot,
  LabSessionStatus,
  LabStartContext,
  LabSymptomReport,
  RuntimeCapability,
  RuntimeKind,
  RuntimeMode,
  RuntimeSelectionError,
  SelectedRuntime,
  SkippedRuntime,
} from '@sra/domain/runtime'

export type {
  LabBaseline,
  LabRuntimeAdapter,
  LabRuntimeError,
  LabRuntimeSpec,
  LabSessionSnapshot,
  LabSessionStatus,
  LabStartContext,
  LabSymptomReport,
  RuntimeCapability,
  RuntimeKind,
  RuntimeMode,
  RuntimeSelectionError,
  SelectedRuntime,
  SkippedRuntime,
}

export const RUNTIME_LABELS: Readonly<Record<RuntimeKind, string>> = {
  feauxbernetes: 'Feauxbernetes browser simulator',
  'linux-shell': 'Linux shell (just-bash)',
  'v86-linux': 'Linux VM (v86)',
  'browser-k8s': 'Browser Kubernetes',
  netpath: 'Follow the packet (request-path simulator)',
  'cluster-runner': 'Cluster lab runner',
}

export const MODE_LABELS: Readonly<Record<RuntimeMode, string>> = {
  browser: 'Browser',
  cluster: 'Cluster',
}

export const TELEMETRY_LABELS: Readonly<Record<TelemetryMode, string>> = {
  none: 'None',
  simulated: 'Simulated',
  live: 'Live',
}

export function formatRuntimeLabel(kind: RuntimeKind): string {
  return RUNTIME_LABELS[kind]
}

export function formatRuntimeError(error: LabRuntimeError): string {
  switch (error.code) {
    case 'not_started':
    case 'already_started':
    case 'unsupported':
    case 'invalid_config':
    case 'operation_failed':
      return error.message
    case 'api_error':
      return error.error.message
    default:
      return assertNever(error)
  }
}

function describeSkipped(skipped: SkippedRuntime): string {
  const name = formatRuntimeLabel(skipped.runtime)
  if (skipped.telemetryUnsupported && skipped.missingCapabilities.length > 0) {
    return `${name} does not support live telemetry and is missing ${skipped.missingCapabilities.join(', ')}`
  }
  if (skipped.telemetryUnsupported) {
    return `${name} does not support live telemetry`
  }
  return `${name} is not available in this browser (${skipped.missingCapabilities.join(', ')})`
}

export function formatFallbackNotice(selected: SelectedRuntime): string | null {
  if (!selected.usedFallback || selected.skipped.length === 0) return null
  const reasons = selected.skipped.map(describeSkipped).join('; ')
  return `Using ${formatRuntimeLabel(selected.runtime)} instead: ${reasons}.`
}

export function isClusterRunnerUnavailable(error: RuntimeSelectionError): boolean {
  return (
    error.kind === 'no_compatible_runtime' &&
    error.attempts.some(
      (attempt) =>
        attempt.runtime === 'cluster-runner' &&
        attempt.missingCapabilities.includes('cluster-runner')
    )
  )
}

export function formatSelectionError(error: RuntimeSelectionError): string {
  switch (error.kind) {
    case 'no_runtime_candidates':
      return 'This exercise does not declare any compatible lab runtime.'
    case 'no_compatible_runtime': {
      const reasons = error.attempts.map(describeSkipped).join('; ')
      return `No supported runtime is available for this exercise: ${reasons}.`
    }
    default:
      return assertNever(error)
  }
}

export function toSymptomSlug(raw: string): string {
  const normalized = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  return normalized.length > 0 ? normalized : 'symptom'
}

export function createDeterministicClock(
  startMs = 1_700_000_000_000,
  stepMs = 1_000
): () => number {
  let current = startMs
  return () => {
    const value = current
    current += stepMs
    return value
  }
}
