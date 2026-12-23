import type { Fault, Symptom } from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'
import { err, ok, type Result } from '@sra/domain/result'
import {
  crashCopy,
  createCluster,
  health,
  reconcile,
  setBox,
  setWish,
  summary,
  unplugCopy,
  type ClusterSpec,
  type ClusterState,
  type Wish,
} from '@sra/engine/cluster'

import {
  createDeterministicClock,
  toSymptomSlug,
  type LabBaseline,
  type LabRuntimeAdapter,
  type LabRuntimeError,
  type LabSessionSnapshot,
  type LabSessionStatus,
  type LabStartContext,
  type LabSymptomReport,
} from './adapter'

export type FeauxbernetesAction =
  | { readonly type: 'reconcile' }
  | { readonly type: 'restore_box'; readonly boxId: string }
  | {
      readonly type: 'set_wish'
      readonly app: string
      readonly version: string
      readonly copies: number
    }
  | { readonly type: 'rollback'; readonly app: string }

export type FeauxbernetesAdapter = LabRuntimeAdapter & {
  readonly getClusterState: () => ClusterState | null
  readonly getActiveFault: () => Fault | null
  readonly getRecentEvents: () => readonly string[]
  readonly applyRemediation: (
    action: FeauxbernetesAction
  ) => Promise<Result<LabSessionSnapshot, LabRuntimeError>>
}

export type FeauxbernetesAdapterOptions = {
  readonly spec?: ClusterSpec
  readonly now?: () => number
}

const DEFAULT_CLUSTER_SPEC: ClusterSpec = {
  boxes: [
    { id: 'box-a', name: 'Box A', capacity: 4, on: true },
    { id: 'box-b', name: 'Box B', capacity: 4, on: true },
  ],
  wishes: [
    { app: 'web', version: '1.2.0', copies: 2 },
    { app: 'billing', version: '2.0.0', copies: 2 },
    { app: 'search', version: '1.0.0', copies: 1 },
  ],
  database: { version: '14.2', health: 'Healthy' },
  config: {
    startupMs: 1_000,
    stopMs: 1_000,
    versionBehaviour: {},
  },
}

const RECONCILE_PASSES = 6
const EVENT_HISTORY_LIMIT = 12

function targetAppFrom(cluster: ClusterState, target: string): string {
  const parts = target.split('/')
  const candidate = parts[parts.length - 1] ?? target
  if (candidate in cluster.wishes) return candidate
  return Object.keys(cluster.wishes)[0] ?? 'web'
}

function settleCluster(
  initial: ClusterState,
  startNow: number
): { readonly cluster: ClusterState; readonly now: number; readonly events: readonly string[] } {
  let cluster = initial
  let current = startNow
  const events: string[] = []
  for (let pass = 0; pass < RECONCILE_PASSES; pass += 1) {
    current += cluster.config.startupMs
    const step = reconcile(cluster, current)
    cluster = step.cluster
    for (const event of step.events) {
      events.push(event.english)
    }
  }
  return { cluster, now: current, events }
}

function buildClusterDetails(cluster: ClusterState): readonly string[] {
  const appLines = Object.keys(cluster.wishes).map((app) => {
    const appSummary = summary(cluster, app)
    const appHealth = health(cluster, app)
    const version = cluster.wishes[app]?.version ?? 'unknown'
    return `${app}@${version}: ${appHealth} (wants ${appSummary.wants}, has ${appSummary.has})`
  })
  const boxLines = cluster.boxes.map(
    (box) => `${box.name}: ${box.on ? 'online' : 'offline'} (capacity ${box.capacity})`
  )
  return [...appLines, ...boxLines]
}

export function createFeauxbernetesAdapter(
  options: FeauxbernetesAdapterOptions = {}
): FeauxbernetesAdapter {
  const baseSpec = options.spec ?? DEFAULT_CLUSTER_SPEC
  const readNow = options.now ?? createDeterministicClock()

  let context: LabStartContext | null = null
  let cluster: ClusterState | null = null
  let baselineWishes: Readonly<Record<string, Wish>> = {}
  let activeFault: Fault | null = null
  let faultVersion: { readonly app: string; readonly version: string } | null = null
  let status: LabSessionStatus = 'disposed'
  let fakeTime = 0
  let recentEvents: readonly string[] = []

  const appendEvents = (next: readonly string[]) => {
    recentEvents = [...recentEvents, ...next].slice(-EVENT_HISTORY_LIMIT)
  }

  const snapshot = (summaryText: string): LabSessionSnapshot => ({
    runtime: 'feauxbernetes',
    mode: 'browser',
    status,
    summary: summaryText,
    details: cluster ? buildClusterDetails(cluster) : [],
  })

  const boot = (nextContext: LabStartContext): LabSessionSnapshot => {
    context = nextContext
    fakeTime = 0
    recentEvents = []
    activeFault = null
    faultVersion = null
    const settled = settleCluster(createCluster(baseSpec), fakeTime)
    cluster = settled.cluster
    fakeTime = settled.now
    baselineWishes = Object.fromEntries(
      Object.entries(settled.cluster.wishes).map(([app, wish]) => [app, { ...wish }])
    )
    appendEvents(settled.events)
    status = 'ready'
    return snapshot(`Browser cluster ready for ${nextContext.exerciseId} (${nextContext.variant}).`)
  }

  const requireCluster = (): Result<ClusterState, LabRuntimeError> =>
    cluster
      ? ok(cluster)
      : err({
          code: 'not_started',
          message: 'Feauxbernetes runtime has not been started.',
        })

  const start = async (
    nextContext: LabStartContext
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => ok(boot(nextContext))

  const applyBaseline = async (
    baseline: LabBaseline
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const current = requireCluster()
    if (current.kind === 'err') return current

    let nextCluster = current.value
    const app = baseline.parameters?.['app']
    const version = baseline.parameters?.['version']
    const copiesRaw = baseline.parameters?.['copies']
    if (app && version && copiesRaw) {
      const copies = Number.parseInt(copiesRaw, 10)
      if (!Number.isInteger(copies) || copies < 0) {
        return err({
          code: 'invalid_config',
          message: `Invalid baseline replica count: ${copiesRaw}`,
        })
      }
      nextCluster = setWish(nextCluster, { app, version, copies }, fakeTime)
    }

    const settled = settleCluster(nextCluster, fakeTime)
    cluster = settled.cluster
    fakeTime = settled.now
    baselineWishes = Object.fromEntries(
      Object.entries(settled.cluster.wishes).map(([key, wish]) => [key, { ...wish }])
    )
    activeFault = null
    faultVersion = null
    status = 'running'
    appendEvents(settled.events)
    return ok(snapshot(`Baseline applied: ${baseline.description}`))
  }

  const injectFault = async (
    fault: Fault
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const current = requireCluster()
    if (current.kind === 'err') return current

    let nextCluster = current.value
    const app = targetAppFrom(nextCluster, fault.target)

    if (fault.kind === 'box-offline' || fault.kind === 'zone-failure') {
      const targetBox =
        nextCluster.boxes.find((box) => box.id === fault.target)?.id ??
        nextCluster.boxes[0]?.id ??
        'box-a'
      nextCluster = setBox(nextCluster, targetBox, false)
      fakeTime += nextCluster.config.startupMs
      const stepped = reconcile(nextCluster, fakeTime)
      nextCluster = stepped.cluster
      appendEvents(stepped.events.map((event) => event.english))
    } else if (fault.kind === 'unplug-copy' || fault.kind === 'pod-killed') {
      const copy = nextCluster.copies.find((item) => item.app === app)
      if (copy) {
        nextCluster = unplugCopy(nextCluster, copy.id)
      }
    } else if (fault.kind === 'pending-pods' || fault.kind === 'capacity-exhausted') {
      const totalCapacity = nextCluster.boxes.reduce((sum, box) => sum + box.capacity, 0)
      const currentWish = nextCluster.wishes[app] ?? { app, version: '1.0.0', copies: 1 }
      nextCluster = setWish(nextCluster, { ...currentWish, copies: totalCapacity + 2 }, fakeTime)
      fakeTime += nextCluster.config.startupMs
      const stepped = reconcile(nextCluster, fakeTime)
      nextCluster = stepped.cluster
      appendEvents(stepped.events.map((event) => event.english))
    } else {
      const brokenVersion = fault.parameters['version'] ?? `${fault.kind}-broken`
      const currentWish = nextCluster.wishes[app] ?? { app, version: '1.0.0', copies: 1 }
      nextCluster = setWish(nextCluster, { ...currentWish, version: brokenVersion }, fakeTime)
      const copy = nextCluster.copies.find((item) => item.app === app)
      if (copy) {
        nextCluster = crashCopy(nextCluster, copy.id, fakeTime)
      }
      faultVersion = { app, version: brokenVersion }
    }

    cluster = nextCluster
    activeFault = fault
    status = 'fault_injected'
    return ok(snapshot(`Fault active on ${fault.target} (${fault.kind}).`))
  }

  const computeSymptoms = (currentCluster: ClusterState): readonly Symptom[] => {
    const appSymptoms: readonly Symptom[] = Object.keys(currentCluster.wishes).map((app) => {
      const appHealth = health(currentCluster, app)
      const hasCrashed = currentCluster.copies.some(
        (copy) => copy.app === app && copy.state === 'Crashed'
      )
      const runningFaultyVersion =
        faultVersion !== null &&
        faultVersion.app === app &&
        currentCluster.wishes[app]?.version === faultVersion.version
      const degraded = appHealth !== 'Healthy' || hasCrashed || runningFaultyVersion
      return {
        id: toSymptomSlug(`${app}-health`),
        state: degraded ? 'present' : 'absent',
      }
    })

    const offlineBoxes = currentCluster.boxes.some((box) => !box.on)
    if (offlineBoxes) {
      return [...appSymptoms, { id: 'node-offline', state: 'present' }]
    }
    return appSymptoms
  }

  const checkSymptom = async (
    symptomId?: string
  ): Promise<Result<LabSymptomReport, LabRuntimeError>> => {
    const current = requireCluster()
    if (current.kind === 'err') return current

    const allSymptoms = computeSymptoms(current.value)
    const symptoms: readonly Symptom[] = symptomId
      ? allSymptoms.filter((item) => item.id === symptomId).length > 0
        ? allSymptoms.filter((item) => item.id === symptomId)
        : [{ id: toSymptomSlug(symptomId), state: 'unknown' }]
      : allSymptoms

    const presentCount = symptoms.filter((item) => item.state === 'present').length
    const reportSummary =
      presentCount === 0
        ? 'All simulated cluster symptoms have cleared.'
        : `${presentCount} simulated cluster ${presentCount === 1 ? 'symptom is' : 'symptoms are'} still active.`

    return ok({
      checkedAt: readNow(),
      symptoms,
      summary: reportSummary,
    })
  }

  const applyRemediation = async (
    action: FeauxbernetesAction
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const current = requireCluster()
    if (current.kind === 'err') return current

    let nextCluster = current.value
    let message: string

    switch (action.type) {
      case 'reconcile': {
        const settled = settleCluster(nextCluster, fakeTime)
        nextCluster = settled.cluster
        fakeTime = settled.now
        appendEvents(settled.events)
        message = 'Cluster reconciled.'
        break
      }
      case 'restore_box': {
        nextCluster = setBox(nextCluster, action.boxId, true)
        const settled = settleCluster(nextCluster, fakeTime)
        nextCluster = settled.cluster
        fakeTime = settled.now
        appendEvents(settled.events)
        message = `Restored ${action.boxId} and reconciled cluster.`
        break
      }
      case 'set_wish': {
        nextCluster = setWish(
          nextCluster,
          { app: action.app, version: action.version, copies: action.copies },
          fakeTime
        )
        const settled = settleCluster(nextCluster, fakeTime)
        nextCluster = settled.cluster
        fakeTime = settled.now
        appendEvents(settled.events)
        message = `Updated ${action.app} wish to ${action.copies} copies of ${action.version}.`
        break
      }
      case 'rollback': {
        const targetWish = baselineWishes[action.app]
        if (!targetWish) {
          return err({
            code: 'invalid_config',
            message: `No baseline wish recorded for ${action.app}.`,
          })
        }
        nextCluster = setWish(nextCluster, targetWish, fakeTime)
        const settled = settleCluster(nextCluster, fakeTime)
        nextCluster = settled.cluster
        fakeTime = settled.now
        appendEvents(settled.events)
        if (faultVersion?.app === action.app) {
          faultVersion = null
        }
        message = `Rolled ${action.app} back to baseline ${targetWish.version} (${targetWish.copies} copies).`
        break
      }
      default:
        return assertNever(action)
    }

    cluster = nextCluster
    const anyPresent = computeSymptoms(nextCluster).some((item) => item.state === 'present')
    if (!anyPresent) {
      status = 'running'
      activeFault = null
    }
    return ok(snapshot(message))
  }

  const reset = async (): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    if (!context) {
      return err({
        code: 'not_started',
        message: 'Feauxbernetes runtime has not been started.',
      })
    }
    return ok(boot(context))
  }

  const dispose = async (): Promise<Result<void, LabRuntimeError>> => {
    context = null
    cluster = null
    baselineWishes = {}
    activeFault = null
    faultVersion = null
    recentEvents = []
    status = 'disposed'
    return ok(undefined)
  }

  return {
    kind: 'feauxbernetes',
    mode: 'browser',
    capabilities: ['feauxbernetes', 'telemetry'],
    start,
    applyBaseline,
    injectFault,
    checkSymptom,
    reset,
    dispose,
    getClusterState: () => cluster,
    getActiveFault: () => activeFault,
    getRecentEvents: () => recentEvents,
    applyRemediation,
  }
}
