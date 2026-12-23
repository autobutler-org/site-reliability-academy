import type { DecisionScenario } from '../types'
import { LAUNCH_OR_FIX } from './launchOrFix'
import { NINES_HALF_YEAR } from './ninesHalfYear'
import { NINES_YEAR } from './ninesYear'
import { POLICY_NEGOTIATION } from './policyNegotiation'

export { LAUNCH_OR_FIX, NINES_HALF_YEAR, NINES_YEAR, POLICY_NEGOTIATION }
export * from './notebooksQuarterPolicy'

/** Every decision scenario, by id. Lessons name one in `do.scenario`; the course validator checks it. */
export const SCENARIOS: readonly DecisionScenario[] = [
  NINES_HALF_YEAR,
  NINES_YEAR,
  LAUNCH_OR_FIX,
  POLICY_NEGOTIATION,
]

export function findScenario(id: string): DecisionScenario | undefined {
  return SCENARIOS.find((scenario) => scenario.id === id)
}
