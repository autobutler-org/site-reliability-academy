import type { SloScenario } from '../types'
import {
  CHECKOUT_BUDGET_RUNOUT,
  CHECKOUT_SLOW_DEGRADATION,
  CHECKOUT_TIGHTEST_TARGET,
} from './checkout'
import { NOTEBOOKS_QUARTER_BUDGET } from './notebooksQuarter'

export {
  CHECKOUT_BUDGET_RUNOUT,
  CHECKOUT_SLOW_DEGRADATION,
  CHECKOUT_TIGHTEST_TARGET,
  NOTEBOOKS_QUARTER_BUDGET,
}

export const SLO_SCENARIOS: readonly SloScenario[] = [
  CHECKOUT_BUDGET_RUNOUT,
  CHECKOUT_TIGHTEST_TARGET,
  CHECKOUT_SLOW_DEGRADATION,
  NOTEBOOKS_QUARTER_BUDGET,
]

export function findSloScenario(id: string): SloScenario | undefined {
  return SLO_SCENARIOS.find((scenario) => scenario.id === id)
}
