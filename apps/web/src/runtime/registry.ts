import type { Fault } from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'
import {
  runtimeSpecForRunsIn,
  type LabBaseline,
  type LabRuntimeSpec,
  type RuntimeCapability,
  type RuntimeKind,
} from '@sra/domain/runtime'

import type { ExerciseEntry } from '../academy/exerciseModel'
import type { ApiClient } from '../api'
import { createClusterRunnerAdapter, type ClusterRunnerAdapter } from './clusterRunnerAdapter'
import {
  createExternalBrowserK8sAdapter,
  type ExternalBrowserK8sAdapter,
  type ExternalBrowserK8sProvider,
} from './externalK8sAdapter'
import { createFeauxbernetesAdapter, type FeauxbernetesAdapter } from './feauxbernetesAdapter'
import {
  createShellMissionAdapter,
  createV86LinuxAdapter,
  type ShellMissionAdapter,
} from './terminalAdapter'
import type { LabRuntimeAdapter } from './adapter'

export type ExerciseRuntimeProfile = {
  readonly spec: LabRuntimeSpec
  readonly baseline: LabBaseline
  readonly fault: Fault
  readonly terminalMissionId?: string
}

export type ActiveLabAdapter =
  | { readonly kind: 'feauxbernetes'; readonly adapter: FeauxbernetesAdapter }
  | { readonly kind: 'linux-shell'; readonly adapter: ShellMissionAdapter }
  | { readonly kind: 'v86-linux'; readonly adapter: LabRuntimeAdapter }
  | { readonly kind: 'browser-k8s'; readonly adapter: ExternalBrowserK8sAdapter }
  | { readonly kind: 'cluster-runner'; readonly adapter: ClusterRunnerAdapter }

export type BrowserCapabilityOptions = {
  readonly externalK8sProvider?: ExternalBrowserK8sProvider
  readonly includeClusterRunner?: boolean
}

export function detectBrowserCapabilities(
  options: BrowserCapabilityOptions = {}
): readonly RuntimeCapability[] {
  const base: readonly RuntimeCapability[] = [
    'feauxbernetes',
    'linux-shell',
    'telemetry',
    ...(options.includeClusterRunner === false ? [] : (['cluster-runner'] as const)),
  ]
  return options.externalK8sProvider?.isSupported() ? [...base, 'browser-k8s'] : base
}

const OUTLINE_PROFILES: Readonly<Record<string, ExerciseRuntimeProfile>> = {
  'outage-1-1': {
    spec: {
      requiredCapabilities: [],
      memoryBudgetMb: 256,
      telemetry: 'simulated',
      fallbackOrder: ['feauxbernetes'],
    },
    baseline: {
      id: 'baseline-web-v1',
      description: 'web@1.2.0 running 2 healthy copies across Box A and Box B',
      parameters: { app: 'web', version: '1.2.0', copies: '2' },
    },
    fault: {
      kind: 'crash-loop',
      target: 'deployment/web',
      parameters: { version: '1.2.1-bad-probe' },
    },
  },
  'outage-1-2': {
    spec: {
      requiredCapabilities: [],
      memoryBudgetMb: 256,
      telemetry: 'none',
      fallbackOrder: ['v86-linux', 'linux-shell'],
    },
    baseline: {
      id: 'baseline-linux-shell',
      description: 'Inkwell service host with live and decoy config files',
    },
    fault: {
      kind: 'missing-handoff-config',
      target: '/home/user/handoff/billing.conf',
      parameters: {},
    },
    terminalMissionId: 'config-hunt',
  },
  'outage-1-5': {
    spec: {
      requiredCapabilities: [],
      memoryBudgetMb: 512,
      telemetry: 'simulated',
      fallbackOrder: ['browser-k8s', 'feauxbernetes'],
    },
    baseline: {
      id: 'baseline-billing-v2',
      description: 'billing@2.0.0 running 2 healthy copies',
      parameters: { app: 'billing', version: '2.0.0', copies: '2' },
    },
    fault: {
      kind: 'bad-config-rollout',
      target: 'deployment/billing',
      parameters: { version: '2.0.1-bad-config' },
    },
  },
  'outage-1-8': {
    spec: {
      requiredCapabilities: [],
      memoryBudgetMb: 512,
      telemetry: 'simulated',
      fallbackOrder: ['browser-k8s', 'feauxbernetes'],
    },
    baseline: {
      id: 'baseline-search-v1',
      description: 'search@1.0.0 running 1 healthy copy',
      parameters: { app: 'search', version: '1.0.0', copies: '1' },
    },
    fault: {
      kind: 'pending-pods',
      target: 'deployment/search',
      parameters: {},
    },
  },
  'outage-2-6': {
    spec: {
      requiredCapabilities: [],
      memoryBudgetMb: 256,
      telemetry: 'none',
      fallbackOrder: ['linux-shell'],
    },
    baseline: {
      id: 'baseline-log-triage',
      description: 'Inkwell log directory with recent error logs',
    },
    fault: {
      kind: 'log-triage',
      target: '/var/log/inkwell',
      parameters: {},
    },
    terminalMissionId: 'log-what-broke',
  },
}

export function resolveExerciseRuntimeProfile(entry: ExerciseEntry): ExerciseRuntimeProfile {
  const known = OUTLINE_PROFILES[entry.exercise.id]
  if (known) return known

  const requirements =
    entry.runsIn === 'cluster'
      ? { memoryBudgetMb: 4096, telemetry: 'live' as const }
      : entry.runsIn === 'both'
        ? { memoryBudgetMb: 512, telemetry: 'simulated' as const }
        : { memoryBudgetMb: 256, telemetry: 'simulated' as const }

  return {
    spec: runtimeSpecForRunsIn(entry.runsIn, requirements),
    baseline: {
      id: `baseline-${entry.exercise.id}`,
      description: `Healthy baseline for ${entry.exercise.title}`,
    },
    fault: {
      kind: entry.runsIn === 'cluster' ? 'cluster-degradation' : 'bad-config-rollout',
      target: 'deployment/web',
      parameters: { version: '1.2.1-fault' },
    },
  }
}

export type AdapterFactoryDeps = {
  readonly api: ApiClient
  readonly profile: ExerciseRuntimeProfile
  readonly externalK8sProvider?: ExternalBrowserK8sProvider
  readonly now?: () => number
}

export function createLabRuntimeAdapter(
  kind: RuntimeKind,
  deps: AdapterFactoryDeps
): ActiveLabAdapter {
  switch (kind) {
    case 'feauxbernetes':
      return {
        kind: 'feauxbernetes',
        adapter: createFeauxbernetesAdapter({ now: deps.now }),
      }
    case 'linux-shell':
      return {
        kind: 'linux-shell',
        adapter: createShellMissionAdapter({
          missionId: deps.profile.terminalMissionId,
          now: deps.now,
        }),
      }
    case 'v86-linux':
      return {
        kind: 'v86-linux',
        adapter: createV86LinuxAdapter({ now: deps.now }),
      }
    case 'browser-k8s':
      return {
        kind: 'browser-k8s',
        adapter: createExternalBrowserK8sAdapter({
          provider: deps.externalK8sProvider,
          now: deps.now,
        }),
      }
    case 'cluster-runner':
      return {
        kind: 'cluster-runner',
        adapter: createClusterRunnerAdapter(deps.api, { now: deps.now }),
      }
    default:
      return assertNever(kind)
  }
}
