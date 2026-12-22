import { simulateScenario } from './model'
import type {
  FailureScenarioSet,
  PredictionAttempt,
  ScenarioProgress,
  SessionAction,
  SessionState,
} from './types'

function initialScenarioMap(set: FailureScenarioSet): Readonly<Record<string, ScenarioProgress>> {
  return Object.fromEntries(
    set.scenarios.map((scenario) => [scenario.id, { status: 'predicting', selected: null }])
  )
}

function initialAttemptMap(
  set: FailureScenarioSet
): Readonly<Record<string, readonly PredictionAttempt[]>> {
  return Object.fromEntries(set.scenarios.map((scenario) => [scenario.id, []]))
}

export function startSession(set: FailureScenarioSet, seed?: number): SessionState {
  const defaultSeed = seed ?? set.scenarios[0]?.seed ?? 1
  return {
    setId: set.id,
    currentIndex: 0,
    seed: defaultSeed,
    scenarios: initialScenarioMap(set),
    attempts: initialAttemptMap(set),
  }
}

export function correctScenarioCount(set: FailureScenarioSet, state: SessionState): number {
  return set.scenarios.filter((scenario) => {
    const history = state.attempts[scenario.id] ?? []
    const latest = history.at(-1)
    return latest?.correct === true
  }).length
}

export function firstTryCorrectCount(set: FailureScenarioSet, state: SessionState): number {
  return set.scenarios.filter((scenario) => state.attempts[scenario.id]?.[0]?.correct === true)
    .length
}

export function completedScenarioCount(set: FailureScenarioSet, state: SessionState): number {
  return set.scenarios.filter((scenario) => (state.attempts[scenario.id]?.length ?? 0) > 0).length
}

export function isSessionGoalMet(set: FailureScenarioSet, state: SessionState): boolean {
  return correctScenarioCount(set, state) >= set.requiredCorrect
}

export function reduceSession(
  set: FailureScenarioSet,
  state: SessionState,
  action: SessionAction
): SessionState {
  const currentScenario = set.scenarios[state.currentIndex]
  if (!currentScenario) return state

  switch (action.type) {
    case 'selectScenario': {
      if (action.index < 0 || action.index >= set.scenarios.length) return state
      if (action.index === state.currentIndex) return state
      return {
        ...state,
        currentIndex: action.index,
      }
    }

    case 'choosePrediction': {
      const progress = state.scenarios[currentScenario.id]
      if (!progress || progress.status !== 'predicting') return state
      if (!currentScenario.choices.includes(action.choice)) return state
      if (progress.selected === action.choice) return state
      return {
        ...state,
        scenarios: {
          ...state.scenarios,
          [currentScenario.id]: { status: 'predicting', selected: action.choice },
        },
      }
    }

    case 'submitPrediction': {
      const progress = state.scenarios[currentScenario.id]
      if (!progress || progress.status !== 'predicting' || progress.selected === null) {
        return state
      }
      const scenarioSeed =
        state.seed === set.scenarios[0]?.seed
          ? currentScenario.seed
          : state.seed + state.currentIndex
      const result = simulateScenario(currentScenario, scenarioSeed)
      const correct = progress.selected === result.outcome.classification
      const attempt: PredictionAttempt = {
        predicted: progress.selected,
        actual: result.outcome.classification,
        correct,
        seed: scenarioSeed,
      }
      return {
        ...state,
        scenarios: {
          ...state.scenarios,
          [currentScenario.id]: {
            status: 'revealed',
            predicted: progress.selected,
            result,
            correct,
          },
        },
        attempts: {
          ...state.attempts,
          [currentScenario.id]: [...(state.attempts[currentScenario.id] ?? []), attempt],
        },
      }
    }

    case 'retryScenario': {
      const progress = state.scenarios[currentScenario.id]
      if (!progress || progress.status !== 'revealed') return state
      return {
        ...state,
        scenarios: {
          ...state.scenarios,
          [currentScenario.id]: { status: 'predicting', selected: null },
        },
      }
    }

    case 'reseed':
      return startSession(set, action.seed)

    case 'resetAll':
      return startSession(set, state.seed)

    default:
      return action satisfies never
  }
}
