import type { AiSummaryScenario } from '../types'
import { INKWELL_AI_INCIDENT_ROOM } from './inkwell'

export { INKWELL_AI_INCIDENT_ROOM }

export const AI_SUMMARY_SCENARIOS: readonly AiSummaryScenario[] = [INKWELL_AI_INCIDENT_ROOM]

export const findAiSummaryScenario = (id: string): AiSummaryScenario | undefined =>
  AI_SUMMARY_SCENARIOS.find((scenario) => scenario.id === id)
