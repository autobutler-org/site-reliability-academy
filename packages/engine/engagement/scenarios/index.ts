import type { EngagementScenario } from '../types'
import type { WiderJobScenario } from '../widerJobTypes'
import { INKWELL_SRE_ENGAGEMENT } from './inkwell'
import { INKWELL_WIDER_JOB } from './week26'

export { INKWELL_SRE_ENGAGEMENT, INKWELL_WIDER_JOB }

export const ENGAGEMENT_SCENARIOS: readonly EngagementScenario[] = [INKWELL_SRE_ENGAGEMENT]

export const findEngagementScenario = (id: string): EngagementScenario | undefined =>
  ENGAGEMENT_SCENARIOS.find((scenario) => scenario.id === id)

export const WIDER_JOB_SCENARIOS: readonly WiderJobScenario[] = [INKWELL_WIDER_JOB]

export const findWiderJobScenario = (id: string): WiderJobScenario | undefined =>
  WIDER_JOB_SCENARIOS.find((scenario) => scenario.id === id)
