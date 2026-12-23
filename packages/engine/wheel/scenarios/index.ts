import type { WheelScenario } from '../types'
import { BILLING_RENEWAL_FREEZE } from './billingRenewalFreeze'
import { NOTEBOOKS_EXPORT_COMMAND } from './notebooksExportCommand'
import { NOTEBOOKS_EXPORT_EVENTS, NOTEBOOKS_EXPORT_INCIDENT } from './notebooksExportEvents'
import { NOTEBOOKS_EXPORT_OUTAGE } from './notebooksExportOutage'
import { SEARCH_TIMEOUT_STORM } from './searchTimeoutStorm'

export {
  BILLING_RENEWAL_FREEZE,
  NOTEBOOKS_EXPORT_COMMAND,
  NOTEBOOKS_EXPORT_EVENTS,
  NOTEBOOKS_EXPORT_INCIDENT,
  NOTEBOOKS_EXPORT_OUTAGE,
  SEARCH_TIMEOUT_STORM,
}

export const WHEEL_SCENARIOS: readonly WheelScenario[] = [
  SEARCH_TIMEOUT_STORM,
  BILLING_RENEWAL_FREEZE,
  NOTEBOOKS_EXPORT_OUTAGE,
  NOTEBOOKS_EXPORT_COMMAND,
]

export const findWheelScenario = (id: string): WheelScenario | undefined =>
  WHEEL_SCENARIOS.find((scenario) => scenario.id === id)
