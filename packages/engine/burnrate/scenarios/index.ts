import type { BurnRateScenario } from '../types'
import {
  CHECKOUT_FAST_AND_SLOW,
  CHECKOUT_FLAPPY_BLIP,
  CHECKOUT_QUIET_PERIOD,
  CHECKOUT_SLOW_BURN_LATENCY,
} from './checkout'

export {
  CHECKOUT_FAST_AND_SLOW,
  CHECKOUT_FLAPPY_BLIP,
  CHECKOUT_QUIET_PERIOD,
  CHECKOUT_SLOW_BURN_LATENCY,
}

export const BURN_RATE_SCENARIOS: readonly BurnRateScenario[] = [
  CHECKOUT_FAST_AND_SLOW,
  CHECKOUT_FLAPPY_BLIP,
  CHECKOUT_SLOW_BURN_LATENCY,
  CHECKOUT_QUIET_PERIOD,
]

export function findBurnRateScenario(id: string): BurnRateScenario | undefined {
  return BURN_RATE_SCENARIOS.find((scenario) => scenario.id === id)
}
