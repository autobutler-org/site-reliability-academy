import { checkGoal, generateMonth } from './model'
import type { SloScenario, WorkbenchAction, WorkbenchState } from './types'

const clampDay = (day: number, windowDays: number): number =>
  Math.min(windowDays, Math.max(0, Math.round(day)))

export function startWorkbench(scenario: SloScenario, seed = scenario.seed): WorkbenchState {
  return {
    scenarioId: scenario.id,
    seed,
    sli: scenario.initialSli,
    target: scenario.initialTarget,
    currentDay: 0,
    playing: false,
    disabledEventIds: [],
    goalMet: false,
    checksAttempted: 0,
  }
}

export function reduceWorkbench(
  scenario: SloScenario,
  state: WorkbenchState,
  action: WorkbenchAction
): WorkbenchState {
  switch (action.type) {
    case 'selectSli': {
      if (!scenario.slis.includes(action.sli) || state.sli === action.sli) return state
      return { ...state, sli: action.sli }
    }
    case 'selectTarget': {
      if (!scenario.targets.includes(action.target) || state.target === action.target) return state
      return { ...state, target: action.target }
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
    case 'toggleEvent': {
      const event = scenario.incidents.find((incident) => incident.id === action.eventId)
      if (!event?.optional) return state
      const isDisabled = state.disabledEventIds.includes(action.eventId)
      const nextDisabled = isDisabled
        ? state.disabledEventIds.filter((id) => id !== action.eventId)
        : [...state.disabledEventIds, action.eventId]
      return { ...state, disabledEventIds: nextDisabled }
    }
    case 'restoreEvents': {
      if (state.disabledEventIds.length === 0) return state
      return { ...state, disabledEventIds: [] }
    }
    case 'checkGoal': {
      const month = generateMonth(scenario, state.seed)
      const result = checkGoal(scenario, month, action.answer)
      return {
        ...state,
        lastCheck: result,
        goalMet: state.goalMet || result.correct,
        checksAttempted: state.checksAttempted + 1,
      }
    }
    case 'reseed': {
      return startWorkbench(scenario, action.seed)
    }
    default:
      return action satisfies never
  }
}
