import type { JourneysScenario } from '../types'
import { INKWELL_NOTEBOOKS_JOURNEYS } from './notebooks'

export { INKWELL_NOTEBOOKS_JOURNEYS }

export const JOURNEY_SCENARIOS: readonly JourneysScenario[] = [INKWELL_NOTEBOOKS_JOURNEYS]

export const findJourneyScenario = (id: string): JourneysScenario | undefined =>
  JOURNEY_SCENARIOS.find((scenario) => scenario.id === id)
