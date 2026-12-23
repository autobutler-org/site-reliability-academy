import type { SliSpecScenario } from '../specTypes'
import type { JourneysScenario } from '../types'
import { INKWELL_NOTEBOOKS_JOURNEYS } from './notebooks'
import { INKWELL_PUBLISH_SLI_SPECS } from './publish'

export { INKWELL_NOTEBOOKS_JOURNEYS, INKWELL_PUBLISH_SLI_SPECS }

export const JOURNEY_SCENARIOS: readonly JourneysScenario[] = [INKWELL_NOTEBOOKS_JOURNEYS]

export const findJourneyScenario = (id: string): JourneysScenario | undefined =>
  JOURNEY_SCENARIOS.find((scenario) => scenario.id === id)

export const SLI_SPEC_SCENARIOS: readonly SliSpecScenario[] = [INKWELL_PUBLISH_SLI_SPECS]

export const findSliSpecScenario = (id: string): SliSpecScenario | undefined =>
  SLI_SPEC_SCENARIOS.find((scenario) => scenario.id === id)
