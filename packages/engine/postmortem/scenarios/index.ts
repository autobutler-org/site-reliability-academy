import type { PostmortemScenario } from '../types'
import { INKWELL_EXPORT_POSTMORTEM } from './notebooks'

export { INKWELL_EXPORT_POSTMORTEM }

export const POSTMORTEM_SCENARIOS: readonly PostmortemScenario[] = [INKWELL_EXPORT_POSTMORTEM]

export const findPostmortemScenario = (id: string): PostmortemScenario | undefined =>
  POSTMORTEM_SCENARIOS.find((scenario) => scenario.id === id)
