import type { Fault, Symptom } from '@sra/domain/contract'
import { err, ok, type Result } from '@sra/domain/result'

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

export type ExternalBrowserK8sProviderId = 'k8s.now' | 'webernetes' | (string & {})

export type ExternalBrowserK8sSession = {
  readonly applyBaseline: (
    baseline: LabBaseline
  ) => Promise<Result<readonly string[], LabRuntimeError>>
  readonly injectFault: (fault: Fault) => Promise<Result<readonly string[], LabRuntimeError>>
  readonly checkSymptom: (
    symptomId?: string
  ) => Promise<Result<readonly Symptom[], LabRuntimeError>>
  readonly reset: () => Promise<Result<readonly string[], LabRuntimeError>>
  readonly dispose: () => Promise<Result<void, LabRuntimeError>>
}

export type ExternalBrowserK8sProvider = {
  readonly id: ExternalBrowserK8sProviderId
  readonly displayName: string
  readonly isSupported: () => boolean
  readonly unsupportedReason: () => string
  readonly createSession: (
    context: LabStartContext
  ) => Promise<Result<ExternalBrowserK8sSession, LabRuntimeError>>
}

export type ExternalBrowserK8sAdapter = LabRuntimeAdapter & {
  readonly providerName: string
  readonly unsupportedMessage: string | null
}

export type ExternalBrowserK8sAdapterOptions = {
  readonly provider?: ExternalBrowserK8sProvider
  readonly now?: () => number
}

export function createUnsupportedBrowserK8sProvider(
  id: ExternalBrowserK8sProviderId,
  displayName: string,
  reason = `${displayName} is not supported in this browser; fall back to the built-in Feauxbernetes simulator or cluster runner.`
): ExternalBrowserK8sProvider {
  return {
    id,
    displayName,
    isSupported: () => false,
    unsupportedReason: () => reason,
    createSession: async () =>
      err({
        code: 'unsupported',
        capability: 'browser-k8s',
        message: reason,
      }),
  }
}

const DEFAULT_UNSUPPORTED_MESSAGE =
  'No external browser-Kubernetes runtime (such as k8s.now or webernetes) is enabled or supported in this browser. Fall back to the built-in browser simulator or cluster runner.'

export function createExternalBrowserK8sAdapter(
  options: ExternalBrowserK8sAdapterOptions = {}
): ExternalBrowserK8sAdapter {
  const provider = options.provider
  const readNow = options.now ?? createDeterministicClock()
  const supported = provider ? provider.isSupported() : false
  const providerName = provider ? provider.displayName : 'External browser Kubernetes'
  const unsupportedMessage = supported
    ? null
    : provider
      ? provider.unsupportedReason()
      : DEFAULT_UNSUPPORTED_MESSAGE

  let session: ExternalBrowserK8sSession | null = null
  let status: LabSessionStatus = 'disposed'

  const unsupportedError = (): Result<never, LabRuntimeError> =>
    err({
      code: 'unsupported',
      capability: 'browser-k8s',
      message: unsupportedMessage ?? DEFAULT_UNSUPPORTED_MESSAGE,
    })

  const requireSession = (): Result<
    { readonly provider: ExternalBrowserK8sProvider; readonly session: ExternalBrowserK8sSession },
    LabRuntimeError
  > => {
    if (!provider || !supported) return unsupportedError()
    return session
      ? ok({ provider, session })
      : err({ code: 'not_started', message: `${providerName} has not been started.` })
  }

  const snapshot = (summaryText: string, details: readonly string[]): LabSessionSnapshot => ({
    runtime: 'browser-k8s',
    mode: 'browser',
    status,
    summary: summaryText,
    details,
  })

  const start = async (
    context: LabStartContext
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    if (!provider || !supported) return unsupportedError()
    const created = await provider.createSession(context)
    if (created.kind === 'err') return created
    session = created.value
    status = 'ready'
    return ok(
      snapshot(`${provider.displayName} session ready for ${context.exerciseId}.`, [
        `Provider: ${provider.displayName} (${provider.id})`,
      ])
    )
  }

  const applyBaseline = async (
    baseline: LabBaseline
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireSession()
    if (active.kind === 'err') return active
    const applied = await active.value.session.applyBaseline(baseline)
    if (applied.kind === 'err') return applied
    status = 'running'
    return ok(snapshot(`Baseline applied in ${active.value.provider.displayName}.`, applied.value))
  }

  const injectFault = async (
    fault: Fault
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireSession()
    if (active.kind === 'err') return active
    const injected = await active.value.session.injectFault(fault)
    if (injected.kind === 'err') return injected
    status = 'fault_injected'
    return ok(
      snapshot(
        `Fault active in ${active.value.provider.displayName} (${fault.kind}).`,
        injected.value
      )
    )
  }

  const checkSymptom = async (
    symptomId?: string
  ): Promise<Result<LabSymptomReport, LabRuntimeError>> => {
    const active = requireSession()
    if (active.kind === 'err') return active
    const checked = await active.value.session.checkSymptom(symptomId)
    if (checked.kind === 'err') return checked
    const symptoms: readonly Symptom[] =
      checked.value.length > 0
        ? checked.value
        : [{ id: toSymptomSlug(symptomId ?? 'cluster-health'), state: 'unknown' }]
    const present = symptoms.filter((item) => item.state === 'present').length
    return ok({
      checkedAt: readNow(),
      symptoms,
      summary:
        present === 0
          ? `${active.value.provider.displayName} reports all symptoms cleared.`
          : `${active.value.provider.displayName} reports ${present} active ${present === 1 ? 'symptom' : 'symptoms'}.`,
    })
  }

  const reset = async (): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireSession()
    if (active.kind === 'err') return active
    const resetResult = await active.value.session.reset()
    if (resetResult.kind === 'err') return resetResult
    status = 'ready'
    return ok(snapshot(`${active.value.provider.displayName} session reset.`, resetResult.value))
  }

  const dispose = async (): Promise<Result<void, LabRuntimeError>> => {
    if (!session) {
      status = 'disposed'
      return ok(undefined)
    }
    const disposed = await session.dispose()
    session = null
    status = 'disposed'
    return disposed
  }

  return {
    kind: 'browser-k8s',
    mode: 'browser',
    capabilities: supported ? ['browser-k8s', 'telemetry'] : [],
    providerName,
    unsupportedMessage,
    start,
    applyBaseline,
    injectFault,
    checkSymptom,
    reset,
    dispose,
  }
}
