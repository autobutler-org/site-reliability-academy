import { evaluateGoal, MAX_RULES, simulateScenario } from './model'
import type {
  BurnRateRule,
  BurnRateScenario,
  BurnRateScenarioSet,
  ProgressionAction,
  ProgressionState,
  SimulatorAction,
  SimulatorState,
} from './types'

const clampDay = (day: number, windowDays: number): number =>
  Math.min(windowDays, Math.max(0, Math.round(day)))

const clampThreshold = (value: number): number =>
  Number.isFinite(value) ? Math.min(200, Math.max(0.5, Number(value.toFixed(2)))) : 14.4

function normalizeRule(rule: BurnRateRule): BurnRateRule {
  const longWindowMinutes = Math.max(5, Math.round(rule.longWindowMinutes))
  const shortWindowMinutes =
    rule.shortWindowMinutes !== null &&
    rule.shortWindowMinutes > 0 &&
    rule.shortWindowMinutes < longWindowMinutes
      ? Math.round(rule.shortWindowMinutes)
      : null
  return {
    ...rule,
    longWindowMinutes,
    shortWindowMinutes,
    burnRateThreshold: clampThreshold(rule.burnRateThreshold),
  }
}

export function startSimulator(scenario: BurnRateScenario, seed = scenario.seed): SimulatorState {
  const rules = scenario.initialRules.map(normalizeRule)
  return {
    scenarioId: scenario.id,
    seed,
    rules,
    nextRuleNumber: rules.length + 1,
    currentDay: 0,
    playing: false,
    goalMet: false,
    checksAttempted: 0,
  }
}

export function reduceSimulator(
  scenario: BurnRateScenario,
  state: SimulatorState,
  action: SimulatorAction
): SimulatorState {
  switch (action.type) {
    case 'updateRule': {
      let changed = false
      const rules = state.rules.map((rule) => {
        if (rule.id !== action.ruleId) return rule
        changed = true
        return normalizeRule({
          ...rule,
          name: action.patch.name ?? rule.name,
          enabled: action.patch.enabled ?? rule.enabled,
          longWindowMinutes: action.patch.longWindowMinutes ?? rule.longWindowMinutes,
          shortWindowMinutes:
            action.patch.shortWindowMinutes !== undefined
              ? action.patch.shortWindowMinutes
              : rule.shortWindowMinutes,
          burnRateThreshold: action.patch.burnRateThreshold ?? rule.burnRateThreshold,
        })
      })
      if (!changed) return state
      return { ...state, rules, lastGoalCheck: undefined }
    }

    case 'addRule': {
      if (state.rules.length >= MAX_RULES) return state
      const num = state.nextRuleNumber
      const nextRule: BurnRateRule = {
        id: `rule-${num}`,
        name: `Alert rule ${num}`,
        enabled: true,
        longWindowMinutes: 60,
        shortWindowMinutes: null,
        burnRateThreshold: 12,
      }
      return {
        ...state,
        rules: [...state.rules, nextRule],
        nextRuleNumber: num + 1,
        lastGoalCheck: undefined,
      }
    }

    case 'removeRule': {
      const rules = state.rules.filter((rule) => rule.id !== action.ruleId)
      if (rules.length === state.rules.length) return state
      return { ...state, rules, lastGoalCheck: undefined }
    }

    case 'resetRules': {
      const rules = scenario.initialRules.map(normalizeRule)
      return {
        ...state,
        rules,
        nextRuleNumber: rules.length + 1,
        lastGoalCheck: undefined,
      }
    }

    case 'stepDay': {
      const nextDay = clampDay(state.currentDay + action.delta, scenario.windowDays)
      if (nextDay === state.currentDay && !state.playing) return state
      return { ...state, currentDay: nextDay, playing: false }
    }

    case 'setDay': {
      const nextDay = clampDay(action.day, scenario.windowDays)
      if (nextDay === state.currentDay && !state.playing) return state
      return { ...state, currentDay: nextDay, playing: false }
    }

    case 'setPlaying': {
      if (!action.playing) {
        return state.playing ? { ...state, playing: false } : state
      }
      const startDay = state.currentDay >= scenario.windowDays ? 0 : state.currentDay
      return { ...state, currentDay: startDay, playing: true }
    }

    case 'tick': {
      if (!state.playing) return state
      const nextDay = clampDay(state.currentDay + 1, scenario.windowDays)
      const finished = nextDay >= scenario.windowDays
      return { ...state, currentDay: nextDay, playing: !finished }
    }

    case 'checkGoal': {
      const simulation = simulateScenario(scenario, state.rules, state.seed)
      const evaluation = evaluateGoal(scenario, state.rules, simulation)
      return {
        ...state,
        currentDay: scenario.windowDays,
        playing: false,
        lastGoalCheck: evaluation,
        goalMet: state.goalMet || evaluation.met,
        checksAttempted: state.checksAttempted + 1,
      }
    }

    case 'reseed': {
      return startSimulator(scenario, action.seed)
    }

    default:
      return action satisfies never
  }
}

export function startProgression(set: BurnRateScenarioSet): ProgressionState {
  return {
    setId: set.id,
    currentIndex: 0,
    completedStepIds: [],
  }
}

export function reduceProgression(
  set: BurnRateScenarioSet,
  state: ProgressionState,
  action: ProgressionAction
): ProgressionState {
  switch (action.type) {
    case 'selectStep': {
      const clamped = Math.min(set.steps.length - 1, Math.max(0, Math.round(action.index)))
      if (clamped === state.currentIndex) return state
      return { ...state, currentIndex: clamped }
    }

    case 'markStepComplete': {
      const known = set.steps.some((step) => step.id === action.stepId)
      if (!known || state.completedStepIds.includes(action.stepId)) return state
      return {
        ...state,
        completedStepIds: [...state.completedStepIds, action.stepId],
      }
    }

    default:
      return action satisfies never
  }
}
