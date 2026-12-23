import { parseNumericInput } from './calculator'
import { checkQuantity, computeReferenceSolution } from './model'
import type {
  CalculatorDrafts,
  CapacityWorkshop,
  QuantityId,
  WorkshopAction,
  WorkshopState,
} from './types'

function initialWorkshopDrafts(workshop: CapacityWorkshop, seed: number): CalculatorDrafts {
  const solution = computeReferenceSolution(workshop.exercise, seed)
  return {
    'peak-rps': { rawValue: '', unit: solution.quantities['peak-rps'].preferredUnit },
    'peak-bandwidth': { rawValue: '', unit: solution.quantities['peak-bandwidth'].preferredUnit },
    storage: { rawValue: '', unit: solution.quantities.storage.preferredUnit },
    instances: { rawValue: '', unit: solution.quantities.instances.preferredUnit },
  }
}

function initialQuantityFlags(): Readonly<Record<QuantityId, boolean>> {
  return {
    'peak-rps': false,
    'peak-bandwidth': false,
    storage: false,
    instances: false,
  }
}

function initialQuantityAttempts(): Readonly<Record<QuantityId, number>> {
  return {
    'peak-rps': 0,
    'peak-bandwidth': 0,
    storage: 0,
    instances: 0,
  }
}

function markCompleted(completedStepIds: readonly string[], stepId: string): readonly string[] {
  return completedStepIds.includes(stepId) ? completedStepIds : [...completedStepIds, stepId]
}

export function startWorkshop(
  workshop: CapacityWorkshop,
  seed: number = workshop.exercise.seed
): WorkshopState {
  return {
    workshopId: workshop.id,
    seed,
    currentIndex: 0,
    completedStepIds: [],
    decisionSelections: {},
    decisionResults: {},
    quantityDrafts: initialWorkshopDrafts(workshop, seed),
    quantityAttempts: initialQuantityAttempts(),
    quantityResults: {},
    showWorkedSteps: initialQuantityFlags(),
    goalMet: false,
  }
}

export function reduceWorkshop(
  workshop: CapacityWorkshop,
  state: WorkshopState,
  action: WorkshopAction
): WorkshopState {
  switch (action.type) {
    case 'selectStep': {
      if (action.index < 0 || action.index >= workshop.steps.length) return state
      if (action.index === state.currentIndex) return state
      return {
        ...state,
        currentIndex: action.index,
      }
    }

    case 'selectOption': {
      if (state.decisionSelections[action.stepId] === action.optionId) return state
      return {
        ...state,
        decisionSelections: {
          ...state.decisionSelections,
          [action.stepId]: action.optionId,
        },
      }
    }

    case 'checkDecision': {
      const step = workshop.steps.find((item) => item.id === action.stepId)
      if (!step || step.kind !== 'decision') return state
      const selectedId = state.decisionSelections[action.stepId]
      const option = step.options.find((item) => item.id === selectedId)
      if (!option) {
        return {
          ...state,
          decisionResults: {
            ...state.decisionResults,
            [action.stepId]: {
              status: 'missing',
              message: 'Choose an option before checking your answer.',
            },
          },
        }
      }
      const nextCompleted = option.correct
        ? markCompleted(state.completedStepIds, action.stepId)
        : state.completedStepIds
      return {
        ...state,
        completedStepIds: nextCompleted,
        goalMet: state.goalMet || nextCompleted.length >= workshop.steps.length,
        decisionResults: {
          ...state.decisionResults,
          [action.stepId]: {
            status: option.correct ? 'correct' : 'wrong',
            optionId: option.id,
            explanation: option.explanation,
          },
        },
      }
    }

    case 'setQuantityValue': {
      const current = state.quantityDrafts[action.quantityId]
      if (current.rawValue === action.rawValue) return state
      return {
        ...state,
        quantityDrafts: {
          ...state.quantityDrafts,
          [action.quantityId]: { ...current, rawValue: action.rawValue },
        },
      }
    }

    case 'setQuantityUnit': {
      const current = state.quantityDrafts[action.quantityId]
      if (current.unit === action.unit) return state
      return {
        ...state,
        quantityDrafts: {
          ...state.quantityDrafts,
          [action.quantityId]: { ...current, unit: action.unit },
        },
      }
    }

    case 'checkQuantity': {
      const draft = state.quantityDrafts[action.quantityId]
      const trimmed = draft.rawValue.trim()
      const answer =
        trimmed.length === 0
          ? undefined
          : { value: parseNumericInput(trimmed) ?? Number.NaN, unit: draft.unit }
      const result = checkQuantity(workshop.exercise, action.quantityId, answer, state.seed)
      const isValidationError = result.status === 'missing' || result.status === 'invalid'
      if (isValidationError) {
        return {
          ...state,
          quantityResults: {
            ...state.quantityResults,
            [action.quantityId]: result,
          },
        }
      }
      const isCorrect = result.status === 'correct'
      const nextCompleted = isCorrect
        ? markCompleted(state.completedStepIds, action.stepId)
        : state.completedStepIds
      return {
        ...state,
        completedStepIds: nextCompleted,
        goalMet: state.goalMet || nextCompleted.length >= workshop.steps.length,
        quantityAttempts: {
          ...state.quantityAttempts,
          [action.quantityId]: state.quantityAttempts[action.quantityId] + 1,
        },
        quantityResults: {
          ...state.quantityResults,
          [action.quantityId]: result,
        },
        showWorkedSteps: {
          ...state.showWorkedSteps,
          [action.quantityId]: state.showWorkedSteps[action.quantityId] || isCorrect,
        },
      }
    }

    case 'toggleWorkedStep': {
      if (state.quantityAttempts[action.quantityId] === 0) return state
      return {
        ...state,
        showWorkedSteps: {
          ...state.showWorkedSteps,
          [action.quantityId]: !state.showWorkedSteps[action.quantityId],
        },
      }
    }

    case 'resetStep': {
      const step = workshop.steps.find((item) => item.id === action.stepId)
      if (!step) return state
      if (step.kind === 'quantity') {
        const solution = computeReferenceSolution(workshop.exercise, state.seed)
        const nextResults = { ...state.quantityResults }
        delete nextResults[step.quantityId]
        return {
          ...state,
          quantityDrafts: {
            ...state.quantityDrafts,
            [step.quantityId]: {
              rawValue: '',
              unit: solution.quantities[step.quantityId].preferredUnit,
            },
          },
          quantityResults: nextResults,
        }
      }
      const nextSelections = { ...state.decisionSelections }
      delete nextSelections[step.id]
      const nextResults = { ...state.decisionResults }
      delete nextResults[step.id]
      return {
        ...state,
        decisionSelections: nextSelections,
        decisionResults: nextResults,
      }
    }

    case 'reseed':
      return startWorkshop(workshop, action.seed)

    default:
      return action satisfies never
  }
}
