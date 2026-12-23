import type { Fault, Symptom } from '@sra/domain/contract'
import { err, ok, type Result } from '@sra/domain/result'
import {
  act,
  hopLabel,
  INKWELL_PATH,
  startCase,
  type CaseState,
  type PathAction,
  type PathModel,
  type PathScenario,
} from '@sra/engine/netpath'
import { FOLLOW_THE_PACKET } from '@sra/engine/netpath/scenarios'

import {
  createDeterministicClock,
  type LabBaseline,
  type LabRuntimeAdapter,
  type LabRuntimeError,
  type LabSessionSnapshot,
  type LabSessionStatus,
  type LabStartContext,
  type LabSymptomReport,
} from './adapter'

export type NetpathAdapter = LabRuntimeAdapter & {
  readonly model: PathModel
  readonly getScenario: () => PathScenario | null
  readonly getCase: () => CaseState | null
  readonly act: (action: PathAction) => Promise<Result<LabSessionSnapshot, LabRuntimeError>>
}

export type NetpathAdapterOptions = {
  readonly scenarioId?: string
  readonly now?: () => number
}

const SYMPTOM_IDS = { located: 'failure-located', named: 'failure-named' } as const

export function createNetpathAdapter(options: NetpathAdapterOptions = {}): NetpathAdapter {
  const model = INKWELL_PATH
  const scenario =
    FOLLOW_THE_PACKET.scenarios.find((candidate) => candidate.id === options.scenarioId) ?? null
  const readNow = options.now ?? createDeterministicClock()

  let seed: number | null = null
  let current: CaseState | null = null
  let status: LabSessionStatus = 'disposed'

  const requireCase = (): Result<
    { readonly scenario: PathScenario; readonly current: CaseState },
    LabRuntimeError
  > =>
    scenario && current
      ? ok({ scenario, current })
      : err({ code: 'not_started', message: 'Follow the packet has not been started.' })

  const snapshot = (
    active: PathScenario,
    state: CaseState,
    summary: string
  ): LabSessionSnapshot => {
    const located = state.placements.some((placement) => placement.correct)
    return {
      runtime: 'netpath',
      mode: 'browser',
      status,
      summary,
      details: [
        `Scenario: ${active.title}`,
        `Observations opened: ${state.opened.length}`,
        located
          ? `Failure placed on ${hopLabel(model, active.fault.hop)}`
          : 'Failure not placed yet',
      ],
    }
  }

  const begin = (
    nextSeed: number,
    nextStatus: LabSessionStatus,
    summary: (active: PathScenario) => string
  ): Result<LabSessionSnapshot, LabRuntimeError> => {
    if (!scenario) {
      return err({
        code: 'invalid_config',
        message: `No follow-the-packet scenario named "${options.scenarioId ?? ''}".`,
      })
    }
    seed = nextSeed
    current = startCase(scenario, nextSeed)
    status = nextStatus
    return ok(snapshot(scenario, current, summary(scenario)))
  }

  const start = async (
    context: LabStartContext
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> =>
    begin(context.seed, 'ready', (active) => `Request path ready for ${active.title}.`)

  const applyBaseline = async (
    baseline: LabBaseline
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireCase()
    if (active.kind === 'err') return active
    status = 'running'
    return ok(
      snapshot(
        active.value.scenario,
        active.value.current,
        `Baseline applied: ${baseline.description}`
      )
    )
  }

  const injectFault = async (
    fault: Fault
  ): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireCase()
    if (active.kind === 'err') return active
    status = 'fault_injected'
    return ok(
      snapshot(
        active.value.scenario,
        active.value.current,
        `Reports are coming in: ${active.value.scenario.title} (${fault.kind}).`
      )
    )
  }

  const checkSymptom = async (
    symptomId?: string
  ): Promise<Result<LabSymptomReport, LabRuntimeError>> => {
    const active = requireCase()
    if (active.kind === 'err') return active
    const { stage } = active.value.current
    const all: readonly Symptom[] = [
      { id: SYMPTOM_IDS.located, state: stage === 'looking' ? 'present' : 'absent' },
      { id: SYMPTOM_IDS.named, state: stage === 'solved' ? 'absent' : 'present' },
    ]
    const matching = symptomId ? all.filter((item) => item.id === symptomId) : all
    const symptoms: readonly Symptom[] =
      symptomId && matching.length === 0 ? [{ id: symptomId, state: 'unknown' }] : matching
    const pending = symptoms.filter((item) => item.state === 'present').length
    return ok({
      checkedAt: readNow(),
      symptoms,
      summary:
        stage === 'solved'
          ? `Failure placed and named: ${active.value.scenario.title}.`
          : `${pending} request-path ${pending === 1 ? 'check is' : 'checks are'} still pending.`,
    })
  }

  const step = async (action: PathAction): Promise<Result<LabSessionSnapshot, LabRuntimeError>> => {
    const active = requireCase()
    if (active.kind === 'err') return active
    const next = act(model, active.value.scenario, active.value.current, action)
    current = next
    if (next.stage === 'solved') status = 'running'
    return ok(
      snapshot(
        active.value.scenario,
        next,
        next.stage === 'solved'
          ? `Failure placed and named: ${active.value.scenario.title}.`
          : `Investigating: ${active.value.scenario.title}.`
      )
    )
  }

  const reset = async (): Promise<Result<LabSessionSnapshot, LabRuntimeError>> =>
    seed === null
      ? err({ code: 'not_started', message: 'Follow the packet has not been started.' })
      : begin(seed, 'ready', (active) => `Request path reset for ${active.title}.`)

  const dispose = async (): Promise<Result<void, LabRuntimeError>> => {
    seed = null
    current = null
    status = 'disposed'
    return ok(undefined)
  }

  return {
    kind: 'netpath',
    mode: 'browser',
    capabilities: ['netpath', 'telemetry'],
    start,
    applyBaseline,
    injectFault,
    checkSymptom,
    reset,
    dispose,
    model,
    getScenario: () => scenario,
    getCase: () => current,
    act: step,
  }
}
