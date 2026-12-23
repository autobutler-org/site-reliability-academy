import type { BurnRateScenario, BurnRateScenarioSet } from '../types'
import {
  CHECKOUT_FAST_AND_SLOW,
  CHECKOUT_FLAPPY_BLIP,
  CHECKOUT_QUIET_PERIOD,
  CHECKOUT_SLOW_BURN_LATENCY,
} from './checkout'
import {
  PUBLISH_ALERT_TUNING,
  PUBLISH_MONTH_INCIDENTS,
  PUBLISH_MULTI_WINDOW,
  PUBLISH_SINGLE_THRESHOLD,
  PUBLISH_SINGLE_WINDOW,
} from './publish'

export {
  CHECKOUT_FAST_AND_SLOW,
  CHECKOUT_FLAPPY_BLIP,
  CHECKOUT_QUIET_PERIOD,
  CHECKOUT_SLOW_BURN_LATENCY,
  PUBLISH_ALERT_TUNING,
  PUBLISH_MONTH_INCIDENTS,
  PUBLISH_MULTI_WINDOW,
  PUBLISH_SINGLE_THRESHOLD,
  PUBLISH_SINGLE_WINDOW,
}

export const BURN_RATE_SCENARIOS: readonly BurnRateScenario[] = [
  CHECKOUT_FAST_AND_SLOW,
  CHECKOUT_FLAPPY_BLIP,
  CHECKOUT_SLOW_BURN_LATENCY,
  CHECKOUT_QUIET_PERIOD,
]

export const BURN_RATE_SCENARIO_SETS: readonly BurnRateScenarioSet[] = [PUBLISH_ALERT_TUNING]

export function findBurnRateScenario(id: string): BurnRateScenario | undefined {
  return BURN_RATE_SCENARIOS.find((scenario) => scenario.id === id)
}

export function findBurnRateScenarioSet(id: string): BurnRateScenarioSet | undefined {
  return BURN_RATE_SCENARIO_SETS.find((set) => set.id === id)
}
