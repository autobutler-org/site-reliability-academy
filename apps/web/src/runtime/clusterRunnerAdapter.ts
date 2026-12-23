import type { Fault, RunnerTokenResponse, Symptom } from '@sra/domain/contract'
import { err, ok, type Result } from '@sra/domain/result'

import type { ApiClient } from '../api'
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

export type RunnerCommands = {
  readonly start: string
  readonly verify: string
  readonly reset: string
}

export type ClusterRunnerState = {
  readonly token: RunnerTokenResponse | null
  readonly commands: RunnerCommands | null
  readonly lastReport: LabSymptomReport | null
  readonly baseline: LabBaseline | null
  readonly fault: Fault | null
}

export type ClusterRunnerAdapter = LabRuntimeAdapter & {
  readonly getRunnerState: () => ClusterRunnerState
  readonly rotateToken: () => Promise<Result<RunnerTokenResponse, LabRuntimeError>>
  readonly submitRunnerReport: (
    symptoms: readonly Symptom[]
  ) => Promise<Result<LabSymptomReport, LabRuntimeError>>
}

export type ClusterRunnerAdapterOptions = {
  readonly now?: () => number
}

function buildRunnerCommands(context: LabStartContext, token: string): RunnerCommands {
  return {
    start: `lab start --exercise ${context.exerciseId} --attempt ${context.attemptId} --variant ${context.variant} --token ${token}`,
    verify: `lab verify --attempt ${context.attemptId} --token ${token}`,
    reset: `lab reset --attempt ${context.attemptId} --token ${token}`,
  }
}

export function createClusterRunnerAdapter(
  api: ApiClient,
  options: ClusterRunnerAdapterOptions = {}
): ClusterRunnerAdapter {
  const readNow = options.now ?? createDeterministicClock()

  let context: LabStartContext | null = null
  let token: RunnerTokenResponse | null = null
  let commands: RunnerCommands | null = null
  let lastReport: LabSymptomReport | null = null
  let baseline: LabBaseline | null = null
  let fault: Fault | null = null
  let status: LabSessionStatus = 'disposed'

  const requireStarted = (): Result<
    { readonly context: LabStartContext; readonly token: RunnerTokenResponse },
    LabRuntimeError
  > =>
    context && token
      ? ok({ context, token })
      : err({
          code: 'not_started',
          message: 'Cluster runner handoff has not been started.',
        })

  const snapshot = (summaryText: string): LabSessionSnapshot => ({
    runtime: 'cluster-runner',
    mode: 'cluster',
    status,
    summary: summaryText,
    details: commands
      ? [
          `Attempt token issued for ${token?.attemptId ?? 'unknown'} (short-lived; never asks for kubeconfig or cloud credentials).`,
          `Start: ${commands.start}`,
          `Verify: ${commands.verify}`,
          `Reset: ${commands.reset}`,
        ]
      : [],
  })

  const issueTokenFor = async (
    nextContext: LabStartContext
  ): Promise<Result<RunnerTokenResponse, LabRuntimeError>> => {
    const issued = await api.issueRunnerToken(nextContext.attemptId)
    if (issued.kind === 'err') {
      return err({ code: 'api_error', error: issued.error })
    }
    token = issued.value
    commands = buildRunnerCommands(nextContext, issued.value.token)
    return ok(issued.value)
  }

  const start = async (
    nextContext: LabStartContext
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const issued = await issueTokenFor(nextContext)
    if (issued.kind === 'err') return issued

    context = nextContext
    lastReport = null
    baseline = null
    fault = null
    status = 'running'
    return ok(
      snapshot(
        `Cluster runner handoff ready for ${nextContext.attemptId}. Run lab start on your cluster.`
      )
    )
  }

  const applyBaseline = async (
    nextBaseline: LabBaseline
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    baseline = nextBaseline
    status = 'running'
    return ok(
      snapshot(
        `Cluster baseline configured (${nextBaseline.description}). Run lab start on your cluster.`
      )
    )
  }

  const injectFault = async (
    nextFault: Fault
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    fault = nextFault
    status = 'fault_injected'
    return ok(
      snapshot(
        `Cluster runner will apply the scenario fault when you run lab start. Run lab verify to report symptom status.`
      )
    )
  }

  const submitRunnerReport = async (
    symptoms: readonly Symptom[]
  ): Promise<Result<LabSymptomReport, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    const observedAt = readNow()
    const reported = await api.reportRunner(active.value.token.token, { observedAt, symptoms })
    if (reported.kind === 'err') {
      return err({ code: 'api_error', error: reported.error })
    }
    const present = symptoms.filter((item) => item.state === 'present').length
    const nextReport: LabSymptomReport = {
      checkedAt: observedAt,
      symptoms,
      summary:
        present === 0
          ? `Runner verified ${reported.value.accepted} ${reported.value.accepted === 1 ? 'symptom' : 'symptoms'} cleared.`
          : `Runner reported ${present} active ${present === 1 ? 'symptom' : 'symptoms'} out of ${reported.value.accepted}.`,
    }
    lastReport = nextReport
    return ok(nextReport)
  }

  const checkSymptom = async (
    symptomId?: string
  ): Promise<Result<LabSymptomReport, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active

    const attempt = await api.getAttempt(active.value.context.attemptId)
    if (attempt.kind === 'err') {
      return err({ code: 'api_error', error: attempt.error })
    }

    if (lastReport) {
      if (!symptomId) return ok(lastReport)
      const slug = toSymptomSlug(symptomId)
      const filtered = lastReport.symptoms.filter((item) => item.id === slug)
      return ok({
        checkedAt: lastReport.checkedAt,
        symptoms: filtered.length > 0 ? filtered : [{ id: slug, state: 'unknown' }],
        summary: lastReport.summary,
      })
    }

    const fallbackId = symptomId ? toSymptomSlug(symptomId) : 'runner-report'
    return ok({
      checkedAt: readNow(),
      symptoms: [{ id: fallbackId, state: 'unknown' }],
      summary: 'Waiting for a lab verify report from your cluster runner.',
    })
  }

  const rotateToken = async (): Promise<Result<RunnerTokenResponse, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    return issueTokenFor(active.value.context)
  }

  const reset = async (): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireStarted()
    if (active.kind === 'err') return active
    const issued = await issueTokenFor(active.value.context)
    if (issued.kind === 'err') return issued
    lastReport = null
    status = 'ready'
    return ok(
      snapshot(
        `Issued a fresh short-lived token for ${active.value.context.attemptId}. Run lab reset then lab start on your cluster.`
      )
    )
  }

  const dispose = async (): Promise<Result<void, LabRuntimeError>> => {
    context = null
    token = null
    commands = null
    lastReport = null
    baseline = null
    fault = null
    status = 'disposed'
    return ok(undefined)
  }

  return {
    kind: 'cluster-runner',
    mode: 'cluster',
    capabilities: ['cluster-runner', 'telemetry'],
    start,
    applyBaseline,
    injectFault,
    checkSymptom,
    reset,
    dispose,
    getRunnerState: () => ({ token, commands, lastReport, baseline, fault }),
    rotateToken,
    submitRunnerReport,
  }
}
