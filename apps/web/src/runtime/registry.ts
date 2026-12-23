import { loadOutline } from '@sra/content/outline'
import type { Act, Exercise, ExerciseRuntime } from '@sra/content/schema'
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
import { createNetpathAdapter, type NetpathAdapter } from './netpathAdapter'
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
  readonly scenarioId?: string
}

export type ActiveLabAdapter =
  | { readonly kind: 'feauxbernetes'; readonly adapter: FeauxbernetesAdapter }
  | { readonly kind: 'linux-shell'; readonly adapter: ShellMissionAdapter }
  | { readonly kind: 'v86-linux'; readonly adapter: LabRuntimeAdapter }
  | { readonly kind: 'browser-k8s'; readonly adapter: ExternalBrowserK8sAdapter }
  | { readonly kind: 'netpath'; readonly adapter: NetpathAdapter }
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
    'netpath',
    'telemetry',
    ...(options.includeClusterRunner === false ? [] : (['cluster-runner'] as const)),
  ]
  return options.externalK8sProvider?.isSupported() ? [...base, 'browser-k8s'] : base
}

const OUTLINE_PROFILES: Readonly<Record<string, ExerciseRuntimeProfile>> = {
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

const profileOf = (runtime: ExerciseRuntime): ExerciseRuntimeProfile => ({
  spec: {
    requiredCapabilities: runtime.requiredCapabilities,
    memoryBudgetMb: runtime.memoryBudgetMb,
    telemetry: runtime.telemetry,
    fallbackOrder: runtime.fallbackOrder,
  },
  baseline: runtime.baseline,
  fault: runtime.fault,
  ...(runtime.missionId === undefined ? {} : { terminalMissionId: runtime.missionId }),
  ...(runtime.scenarioId === undefined ? {} : { scenarioId: runtime.scenarioId }),
})

const exercisesOf = (act: Act): readonly Exercise[] => [
  ...act.modules.flatMap((module) => [
    ...module.lectures.map((lecture) => lecture.exercise),
    module.outage,
  ]),
  act.final,
]

const outlineProfiles = (): ReadonlyMap<string, ExerciseRuntimeProfile> => {
  const outline = loadOutline()
  return new Map(
    (outline.kind === 'ok' ? outline.value.acts : [])
      .flatMap(exercisesOf)
      .flatMap((exercise) =>
        exercise.runtime === undefined ? [] : [[exercise.id, profileOf(exercise.runtime)] as const]
      )
  )
}

const OUTLINE_RUNTIME_PROFILES = outlineProfiles()

export function resolveExerciseRuntimeProfile(entry: ExerciseEntry): ExerciseRuntimeProfile {
  const known =
    OUTLINE_RUNTIME_PROFILES.get(entry.exercise.id) ?? OUTLINE_PROFILES[entry.exercise.id]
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
    case 'netpath':
      return {
        kind: 'netpath',
        adapter: createNetpathAdapter({ scenarioId: deps.profile.scenarioId, now: deps.now }),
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
