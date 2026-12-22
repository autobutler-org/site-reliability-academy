import { checkAnswers, computeReferenceSolution } from './model'
import type {
  CalculatorAction,
  CalculatorDrafts,
  CalculatorState,
  CapacityExercise,
  LearnerAnswer,
  PartialLearnerAnswers,
  QuantityId,
} from './types'

export function parseNumericInput(raw: string): number | null {
  const cleaned = raw.trim().replaceAll(',', '').replaceAll('_', '')
  if (cleaned.length === 0) return null
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(cleaned)) return null
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) ? parsed : null
}

function initialDrafts(exercise: CapacityExercise, seed: number): CalculatorDrafts {
  const solution = computeReferenceSolution(exercise, seed)
  return {
    'peak-rps': { rawValue: '', unit: solution.quantities['peak-rps'].preferredUnit },
    'peak-bandwidth': { rawValue: '', unit: solution.quantities['peak-bandwidth'].preferredUnit },
    storage: { rawValue: '', unit: solution.quantities.storage.preferredUnit },
    instances: { rawValue: '', unit: solution.quantities.instances.preferredUnit },
  }
}

function draftsToAnswers(
  exercise: CapacityExercise,
  drafts: CalculatorDrafts
): PartialLearnerAnswers {
  const entries = exercise.quantities.flatMap((spec): readonly [QuantityId, LearnerAnswer][] => {
    const draft = drafts[spec.id]
    const trimmed = draft.rawValue.trim()
    if (trimmed.length === 0) return []
    const parsed = parseNumericInput(trimmed)
    return [[spec.id, { value: parsed ?? Number.NaN, unit: draft.unit }]]
  })
  return Object.fromEntries(entries)
}

export function startCalculator(
  exercise: CapacityExercise,
  seed: number = exercise.seed
): CalculatorState {
  return {
    exerciseId: exercise.id,
    seed,
    drafts: initialDrafts(exercise, seed),
    attempts: 0,
    goalMet: false,
    showWorkedSolution: false,
  }
}

export function reduceCalculator(
  exercise: CapacityExercise,
  state: CalculatorState,
  action: CalculatorAction
): CalculatorState {
  switch (action.type) {
    case 'setValue': {
      const current = state.drafts[action.quantityId]
      if (current.rawValue === action.rawValue) return state
      return {
        ...state,
        drafts: {
          ...state.drafts,
          [action.quantityId]: { ...current, rawValue: action.rawValue },
        },
      }
    }

    case 'setUnit': {
      const current = state.drafts[action.quantityId]
      if (current.unit === action.unit) return state
      return {
        ...state,
        drafts: {
          ...state.drafts,
          [action.quantityId]: { ...current, unit: action.unit },
        },
      }
    }

    case 'check': {
      const evaluation = checkAnswers(exercise, draftsToAnswers(exercise, state.drafts), state.seed)
      if (evaluation.hasValidationErrors) {
        return {
          ...state,
          lastCheck: evaluation,
        }
      }
      const nextAttempts = state.attempts + 1
      const nextGoalMet = state.goalMet || evaluation.allCorrect
      return {
        ...state,
        attempts: nextAttempts,
        lastCheck: evaluation,
        goalMet: nextGoalMet,
        showWorkedSolution: state.showWorkedSolution || evaluation.allCorrect,
      }
    }

    case 'toggleWorkedSolution': {
      if (state.attempts === 0) return state
      return {
        ...state,
        showWorkedSolution: !state.showWorkedSolution,
      }
    }

    case 'reset':
      return startCalculator(exercise, state.seed)

    case 'reseed':
      return startCalculator(exercise, action.seed)

    default:
      return action satisfies never
  }
}
