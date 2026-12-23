import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { Attempt, AttemptId, ExerciseId, Symptom } from '@sra/domain/contract'
import { seedFromKey } from '@sra/domain/random'
import type { Result } from '@sra/domain/result'
import {
  parseRuntimeCapability,
  selectRuntime,
  type LabRuntimeError,
  type LabSessionSnapshot,
  type LabSymptomReport,
  type RuntimeCapability,
  type RuntimeSelectionError,
  type SelectedRuntime,
} from '@sra/domain/runtime'

import type { PathAction } from '@sra/engine/netpath'

import type { ApiClient } from '../api'
import type { ShellResult } from '../features/terminal/shellRuntime'
import type { ExternalBrowserK8sProvider } from './externalK8sAdapter'
import type { FeauxbernetesAction } from './feauxbernetesAdapter'
import {
  createLabRuntimeAdapter,
  type ActiveLabAdapter,
  type ExerciseRuntimeProfile,
} from './registry'

export type LabWorkspaceState =
  | {
      readonly phase: 'unsupported'
      readonly selectionError: RuntimeSelectionError
    }
  | {
      readonly phase: 'idle'
      readonly selected: SelectedRuntime
    }
  | {
      readonly phase: 'starting'
      readonly selected: SelectedRuntime
      readonly attemptId: AttemptId
    }
  | {
      readonly phase: 'ready'
      readonly selected: SelectedRuntime
      readonly attemptId: AttemptId
      readonly active: ActiveLabAdapter
      readonly snapshot: LabSessionSnapshot
      readonly symptoms: LabSymptomReport
      readonly runGeneration: number
      readonly actionError: LabRuntimeError | null
    }
  | {
      readonly phase: 'error'
      readonly selected: SelectedRuntime
      readonly attemptId: AttemptId
      readonly error: LabRuntimeError
    }

type ResolvedSession = {
  readonly key: string
  readonly state: Extract<LabWorkspaceState, { readonly phase: 'ready' | 'error' }>
}

export type UseLabRuntimeOptions = {
  readonly exerciseId: ExerciseId
  readonly profile: ExerciseRuntimeProfile
  readonly activeAttempt: Attempt | null
  readonly api: ApiClient
  readonly availableCapabilities: readonly RuntimeCapability[]
  readonly externalK8sProvider?: ExternalBrowserK8sProvider
  readonly now?: () => number
}

export type LabRuntimeController = {
  readonly state: LabWorkspaceState
  readonly checkSymptoms: () => Promise<void>
  readonly resetLab: () => Promise<void>
  readonly runFeauxbernetesAction: (action: FeauxbernetesAction) => Promise<void>
  readonly runShellCommand: (command: string) => Promise<ShellResult | null>
  readonly runNetpathAction: (action: PathAction) => Promise<void>
  readonly rotateRunnerToken: () => Promise<void>
  readonly reportRunnerSymptoms: (symptoms: readonly Symptom[]) => Promise<void>
}

async function prepareSession(
  active: ActiveLabAdapter,
  profile: ExerciseRuntimeProfile,
  initialStep: () => Promise<Result<LabSessionSnapshot, LabRuntimeError>>
): Promise<
  Result<
    { readonly snapshot: LabSessionSnapshot; readonly symptoms: LabSymptomReport },
    LabRuntimeError
  >
> {
  const first = await initialStep()
  if (first.kind === 'err') return first
  const baselineApplied = await active.adapter.applyBaseline(profile.baseline)
  if (baselineApplied.kind === 'err') return baselineApplied
  const faulted = await active.adapter.injectFault(profile.fault)
  if (faulted.kind === 'err') return faulted
  const checked = await active.adapter.checkSymptom()
  if (checked.kind === 'err') return checked
  return { kind: 'ok', value: { snapshot: faulted.value, symptoms: checked.value } }
}

export function useLabRuntime({
  exerciseId,
  profile,
  activeAttempt,
  api,
  availableCapabilities,
  externalK8sProvider,
  now,
}: UseLabRuntimeOptions): LabRuntimeController {
  const capabilitiesKey = availableCapabilities.join(',')
  const stableCapabilities = useMemo<readonly RuntimeCapability[]>(
    () =>
      capabilitiesKey.length === 0
        ? []
        : capabilitiesKey.split(',').flatMap((raw) => {
            const parsed = parseRuntimeCapability(raw)
            return parsed.kind === 'ok' ? [parsed.value] : []
          }),
    [capabilitiesKey]
  )
  const selection = useMemo(
    () => selectRuntime(profile.spec, stableCapabilities),
    [profile.spec, stableCapabilities]
  )

  const runningAttemptId =
    activeAttempt && activeAttempt.state.status === 'running' ? activeAttempt.id : null
  const runningVariant =
    activeAttempt && activeAttempt.state.status === 'running' ? activeAttempt.state.variant : null

  const sessionKey =
    selection.kind === 'ok' && runningAttemptId && runningVariant
      ? `${exerciseId}:${runningAttemptId}:${runningVariant}:${selection.value.runtime}`
      : null

  const adapterRef = useRef<ActiveLabAdapter | null>(null)
  const generationRef = useRef(0)
  const nowRef = useRef(now)
  const [resolved, setResolved] = useState<ResolvedSession | null>(null)

  useEffect(() => {
    nowRef.current = now
  }, [now])

  useEffect(() => {
    if (selection.kind !== 'ok' || !runningAttemptId || !runningVariant || !sessionKey) {
      const previous = adapterRef.current
      adapterRef.current = null
      if (previous) void previous.adapter.dispose()
      return
    }

    const selected = selection.value
    let cancelled = false
    generationRef.current += 1
    const runGeneration = generationRef.current
    const created = createLabRuntimeAdapter(selected.runtime, {
      api,
      profile,
      externalK8sProvider,
      now: nowRef.current,
    })

    const boot = async () => {
      const seed = seedFromKey(`${runningAttemptId}:${runningVariant}`)
      const prepared = await prepareSession(created, profile, () =>
        created.adapter.start({
          exerciseId,
          attemptId: runningAttemptId,
          variant: runningVariant,
          seed,
          spec: profile.spec,
        })
      )
      if (cancelled) return
      if (prepared.kind === 'err') {
        setResolved({
          key: sessionKey,
          state: { phase: 'error', selected, attemptId: runningAttemptId, error: prepared.error },
        })
        return
      }

      adapterRef.current = created
      setResolved({
        key: sessionKey,
        state: {
          phase: 'ready',
          selected,
          attemptId: runningAttemptId,
          active: created,
          snapshot: prepared.value.snapshot,
          symptoms: prepared.value.symptoms,
          runGeneration,
          actionError: null,
        },
      })
    }

    void boot()

    return () => {
      cancelled = true
      if (adapterRef.current === created) {
        adapterRef.current = null
      }
      void created.adapter.dispose()
    }
  }, [
    selection,
    runningAttemptId,
    runningVariant,
    sessionKey,
    exerciseId,
    profile,
    api,
    externalK8sProvider,
  ])

  const state: LabWorkspaceState =
    selection.kind === 'err'
      ? { phase: 'unsupported', selectionError: selection.error }
      : !runningAttemptId || !sessionKey
        ? { phase: 'idle', selected: selection.value }
        : resolved && resolved.key === sessionKey
          ? resolved.state
          : { phase: 'starting', selected: selection.value, attemptId: runningAttemptId }

  const updateReady = useCallback(
    (
      active: ActiveLabAdapter,
      transform: (
        current: Extract<LabWorkspaceState, { readonly phase: 'ready' }>
      ) => Extract<LabWorkspaceState, { readonly phase: 'ready' }>
    ) => {
      setResolved((current) => {
        if (!current || current.state.phase !== 'ready' || current.state.active !== active) {
          return current
        }
        return { key: current.key, state: transform(current.state) }
      })
    },
    []
  )

  const checkSymptoms = useCallback(async () => {
    const active = adapterRef.current
    if (!active) return
    const checked = await active.adapter.checkSymptom()
    updateReady(active, (current) =>
      checked.kind === 'ok'
        ? { ...current, symptoms: checked.value, actionError: null }
        : { ...current, actionError: checked.error }
    )
  }, [updateReady])

  const resetLab = useCallback(async () => {
    const active = adapterRef.current
    if (!active) return
    const prepared = await prepareSession(active, profile, () => active.adapter.reset())
    if (prepared.kind === 'err') {
      updateReady(active, (current) => ({ ...current, actionError: prepared.error }))
      return
    }
    generationRef.current += 1
    const nextGeneration = generationRef.current
    updateReady(active, (current) => ({
      ...current,
      snapshot: prepared.value.snapshot,
      symptoms: prepared.value.symptoms,
      runGeneration: nextGeneration,
      actionError: null,
    }))
  }, [profile, updateReady])

  const runFeauxbernetesAction = useCallback(
    async (action: FeauxbernetesAction) => {
      const active = adapterRef.current
      if (!active || active.kind !== 'feauxbernetes') return
      const applied = await active.adapter.applyRemediation(action)
      if (applied.kind === 'err') {
        updateReady(active, (current) => ({ ...current, actionError: applied.error }))
        return
      }
      const checked = await active.adapter.checkSymptom()
      updateReady(active, (current) =>
        checked.kind === 'ok'
          ? { ...current, snapshot: applied.value, symptoms: checked.value, actionError: null }
          : { ...current, snapshot: applied.value, actionError: checked.error }
      )
    },
    [updateReady]
  )

  const runShellCommand = useCallback(
    async (command: string): Promise<ShellResult | null> => {
      const active = adapterRef.current
      if (!active || active.kind !== 'linux-shell') return null
      const executed = await active.adapter.exec(command)
      if (executed.kind === 'err') {
        updateReady(active, (current) => ({ ...current, actionError: executed.error }))
        return null
      }
      const checked = await active.adapter.checkSymptom()
      updateReady(active, (current) =>
        checked.kind === 'ok'
          ? { ...current, symptoms: checked.value, actionError: null }
          : { ...current, actionError: checked.error }
      )
      return executed.value
    },
    [updateReady]
  )

  const runNetpathAction = useCallback(
    async (action: PathAction) => {
      const active = adapterRef.current
      if (!active || active.kind !== 'netpath') return
      const applied = await active.adapter.act(action)
      const checked = await active.adapter.checkSymptom()
      updateReady(active, (current) =>
        applied.kind === 'ok' && checked.kind === 'ok'
          ? { ...current, snapshot: applied.value, symptoms: checked.value, actionError: null }
          : {
              ...current,
              actionError: applied.kind === 'err' ? applied.error : current.actionError,
            }
      )
    },
    [updateReady]
  )

  const rotateRunnerToken = useCallback(async () => {
    const active = adapterRef.current
    if (!active || active.kind !== 'cluster-runner') return
    const rotated = await active.adapter.rotateToken()
    updateReady(active, (current) =>
      rotated.kind === 'ok'
        ? {
            ...current,
            snapshot: {
              ...current.snapshot,
              summary: `Rotated short-lived runner token for ${rotated.value.attemptId}.`,
            },
            actionError: null,
          }
        : { ...current, actionError: rotated.error }
    )
  }, [updateReady])

  const reportRunnerSymptoms = useCallback(
    async (symptoms: readonly Symptom[]) => {
      const active = adapterRef.current
      if (!active || active.kind !== 'cluster-runner') return
      const reported = await active.adapter.submitRunnerReport(symptoms)
      updateReady(active, (current) =>
        reported.kind === 'ok'
          ? { ...current, symptoms: reported.value, actionError: null }
          : { ...current, actionError: reported.error }
      )
    },
    [updateReady]
  )

  return {
    state,
    checkSymptoms,
    resetLab,
    runFeauxbernetesAction,
    runShellCommand,
    runNetpathAction,
    rotateRunnerToken,
    reportRunnerSymptoms,
  }
}
