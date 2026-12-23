import { faultSpace, hopLabel, refKey } from './model'
import { findingsIn, titleOf } from './observe'
import { makeWorld } from './simulate'
import {
  HOP_IDS,
  type Attempt,
  type CaseState,
  type Fault,
  type Finding,
  type HopId,
  type ObservationRef,
  type PathAction,
  type PathModel,
  type PathScenario,
  type PathScenarioSet,
  type SetEvent,
  type SetState,
} from './types'

export const HINT_RUNGS = 3
const UNPROMPTED_HINT_AFTER = 3

const signature = (findings: readonly Finding[]) =>
  findings.map((finding) => `${finding.key}=${finding.value}`).join(';')

function truthOf(model: PathModel, s: PathScenario, refs: readonly ObservationRef[]) {
  const world = makeWorld(model, s.fault, s.background)
  return refs.map((ref) => {
    const findings = findingsIn(world, s, ref)
    return { ref, findings, signature: signature(findings) }
  })
}

/** The index of the first observation a candidate fault disagrees with, or -1 if it fits them all. */
function firstDisagreement(
  model: PathModel,
  s: PathScenario,
  truth: ReturnType<typeof truthOf>,
  candidate: Fault
): number {
  const world = makeWorld(model, candidate, s.background)
  return truth.findIndex((seen) => signature(findingsIn(world, s, seen.ref)) !== seen.signature)
}

function fits(model: PathModel, s: PathScenario, refs: readonly ObservationRef[], hop: HopId) {
  const truth = truthOf(model, s, refs)
  return faultSpace(model, hop, s.fault.startMinute).some(
    (candidate) => firstDisagreement(model, s, truth, candidate) < 0
  )
}

/** The hops where some fault in the fault space produces the same findings on every `refs`. */
export function consistentHops(
  model: PathModel,
  s: PathScenario,
  refs: readonly ObservationRef[]
): readonly HopId[] {
  return HOP_IDS.filter((hop) => fits(model, s, refs, hop))
}

function isOpen(refs: readonly ObservationRef[], ref: ObservationRef): boolean {
  return refs.some((other) => refKey(other) === refKey(ref))
}

/**
 * Why none of `candidates` is what happened, from what has been opened: the observation where the
 * best-fitting candidate disagrees, or an observation that would settle it.
 */
function disagreement(
  model: PathModel,
  s: PathScenario,
  opened: readonly ObservationRef[],
  candidates: readonly Fault[],
  label: string
): string {
  const truth = truthOf(model, s, opened)
  const ranked = candidates
    .map((candidate) => ({ candidate, at: firstDisagreement(model, s, truth, candidate) }))
    .sort((a, b) => (a.at < 0 ? Infinity : a.at) - (b.at < 0 ? Infinity : b.at))
  const best = ranked.at(-1)
  if (!best || best.at < 0) {
    const surviving = ranked.filter((entry) => entry.at < 0).map((entry) => entry.candidate)
    const settles = s.available.find((ref) => {
      const alone = truthOf(model, s, [ref])
      return (
        !isOpen(opened, ref) &&
        surviving.every((candidate) => firstDisagreement(model, s, alone, candidate) >= 0)
      )
    })
    return settles
      ? `Nothing you've looked at rules out ${label} yet. "${titleOf(model, s, settles)}" would.`
      : `Nothing you've looked at rules out ${label} yet, and it isn't what failed. Open something that would tell the two apart.`
  }
  const seen = truth[best.at]
  const expected = findingsIn(makeWorld(model, best.candidate, s.background), s, seen.ref)
  const differs = expected.find(
    (finding) => seen.findings.find((other) => other.key === finding.key)?.value !== finding.value
  )
  const actual = seen.findings.find((finding) => finding.key === differs?.key)
  return `If it were ${label}, "${titleOf(model, s, seen.ref)}" would show ${differs?.says ?? 'something else'}. It shows ${actual?.says ?? 'something else'}.`
}

function placementFeedback(
  model: PathModel,
  s: PathScenario,
  opened: readonly ObservationRef[],
  hop: HopId
): string {
  return (
    s.nearMisses[hop] ??
    disagreement(
      model,
      s,
      opened,
      faultSpace(model, hop, s.fault.startMinute),
      hopLabel(model, hop)
    )
  )
}

export function startCase(s: PathScenario, seed: number = s.seed): CaseState {
  return {
    scenario: s.id,
    seed,
    stage: 'looking',
    opened: s.given,
    hintsUsed: 0,
    placements: [],
    namings: [],
    shown: false,
  }
}

export function allows(
  model: PathModel,
  s: PathScenario,
  state: CaseState,
  a: PathAction
): boolean {
  switch (a.type) {
    case 'inspect':
      return isOpen(s.available, a.ref) && !isOpen(state.opened, a.ref)
    case 'hint':
      return state.stage === 'looking' && state.hintsUsed < HINT_RUNGS
    case 'place':
      return state.stage === 'looking'
    case 'name':
      return (
        state.stage === 'naming' &&
        (model.hops.find((hop) => hop.id === s.fault.hop)?.faults.includes(a.kind) ?? false)
      )
    case 'showMe':
      return state.stage !== 'solved' && state.hintsUsed >= HINT_RUNGS
    default:
      return a satisfies never
  }
}

/** One step of a case. An action the state doesn't allow returns the same state object. */
export function act(model: PathModel, s: PathScenario, state: CaseState, a: PathAction): CaseState {
  if (!allows(model, s, state, a)) return state
  switch (a.type) {
    case 'inspect':
      return { ...state, opened: [...state.opened, a.ref] }
    case 'hint':
      return { ...state, hintsUsed: state.hintsUsed + 1 }
    case 'place': {
      if (a.hop !== s.fault.hop) {
        const placements = [
          ...state.placements,
          {
            hop: a.hop,
            correct: false,
            feedback: placementFeedback(model, s, state.opened, a.hop),
          },
        ]
        return {
          ...state,
          placements,
          hintsUsed:
            placements.length >= UNPROMPTED_HINT_AFTER
              ? Math.min(HINT_RUNGS, state.hintsUsed + 1)
              : state.hintsUsed,
        }
      }
      const possible = consistentHops(model, s, state.opened).filter((hop) => hop !== a.hop)
      return {
        ...state,
        stage: 'naming',
        placements: [...state.placements, { hop: a.hop, correct: true, feedback: '' }],
        ...(possible.length
          ? {
              early: {
                possible,
                settle: (s.decisive ?? s.evidence).find((ref) => !isOpen(state.opened, ref)),
              },
            }
          : {}),
      }
    }
    case 'name': {
      const correct = a.kind === s.fault.kind
      const reply = correct
        ? ''
        : (s.kindReplies[a.kind] ??
          disagreement(
            model,
            s,
            state.opened,
            faultSpace(model, s.fault.hop, s.fault.startMinute).filter((f) => f.kind === a.kind),
            `"${model.kinds[a.kind]}"`
          ))
      return {
        ...state,
        stage: correct ? 'solved' : 'naming',
        namings: [...state.namings, { kind: a.kind, correct, reply }],
      }
    }
    case 'showMe':
      return {
        ...state,
        stage: 'solved',
        shown: true,
        opened: [...state.opened, ...s.evidence.filter((ref) => !isOpen(state.opened, ref))],
        placements:
          state.stage === 'looking'
            ? [...state.placements, { hop: s.fault.hop, correct: true, feedback: '' }]
            : state.placements,
        namings: [...state.namings, { kind: s.fault.kind, correct: true, reply: '' }],
      }
    default:
      return a satisfies never
  }
}

export function replay(
  model: PathModel,
  s: PathScenario,
  seed: number,
  actions: readonly PathAction[]
): CaseState {
  return actions.reduce((state, a) => act(model, s, state, a), startCase(s, seed))
}

export function unaidedOutcome(state: CaseState): 'pending' | 'passed' | 'failed' {
  const helped = state.shown || state.hintsUsed > 0
  const wrong = [...state.placements, ...state.namings].some((answer) => !answer.correct)
  if (helped || wrong) return 'failed'
  return state.stage === 'solved' ? 'passed' : 'pending'
}

export function attemptOf(s: PathScenario, state: CaseState): Attempt {
  return {
    opened: state.opened.filter((ref) => !isOpen(s.given, ref)).length,
    hints: state.hintsUsed,
    wrongPlacements: state.placements.filter((placement) => !placement.correct).length,
    shown: state.shown,
  }
}

export function startSet(set: PathScenarioSet): SetState {
  return {
    current: 0,
    cases: Object.fromEntries(set.scenarios.map((s) => [s.id, startCase(s)])),
    attempts: Object.fromEntries(set.scenarios.map((s) => [s.id, []])),
  }
}

export function reduceSet(
  model: PathModel,
  set: PathScenarioSet,
  state: SetState,
  event: SetEvent
): SetState {
  const s = set.scenarios[state.current]
  switch (event.type) {
    case 'select':
      return event.index >= 0 && event.index < set.scenarios.length
        ? { ...state, current: event.index }
        : state
    case 'again':
      return { ...state, cases: { ...state.cases, [s.id]: startCase(s, event.seed) } }
    case 'act': {
      const before = state.cases[s.id]
      const after = act(model, s, before, event.action)
      if (after === before) return state
      return {
        ...state,
        cases: { ...state.cases, [s.id]: after },
        attempts:
          after.stage === 'solved' && before.stage !== 'solved'
            ? { ...state.attempts, [s.id]: [...state.attempts[s.id], attemptOf(s, after)] }
            : state.attempts,
      }
    }
    default:
      return event satisfies never
  }
}

export function isSetSolved(set: PathScenarioSet, state: SetState): boolean {
  return set.scenarios.every((s) => state.attempts[s.id].length > 0)
}
