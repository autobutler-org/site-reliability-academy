import type { WheelScenario } from '../types'
import { BILLING_RENEWAL_FREEZE } from './billingRenewalFreeze'
import { SEARCH_TIMEOUT_STORM } from './searchTimeoutStorm'

export { BILLING_RENEWAL_FREEZE, SEARCH_TIMEOUT_STORM }

export const WHEEL_SCENARIOS: readonly WheelScenario[] = [
  SEARCH_TIMEOUT_STORM,
  BILLING_RENEWAL_FREEZE,
]

export const findWheelScenario = (id: string): WheelScenario | undefined =>
  WHEEL_SCENARIOS.find((scenario) => scenario.id === id)
