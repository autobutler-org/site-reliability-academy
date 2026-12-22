import type { EngagementScenario } from '../types'
import { INKWELL_SRE_ENGAGEMENT } from './inkwell'

export { INKWELL_SRE_ENGAGEMENT }

export const ENGAGEMENT_SCENARIOS: readonly EngagementScenario[] = [INKWELL_SRE_ENGAGEMENT]

export const findEngagementScenario = (id: string): EngagementScenario | undefined =>
  ENGAGEMENT_SCENARIOS.find((scenario) => scenario.id === id)
