import type { PostmortemReviewScenario } from '../reviewTypes'
import type { PostmortemScenario } from '../types'
import { INKWELL_EXPORT_POSTMORTEM } from './notebooks'
import { INKWELL_EXPORT_REVIEW } from './notebooksReview'

export { INKWELL_EXPORT_POSTMORTEM, INKWELL_EXPORT_REVIEW }

export const POSTMORTEM_SCENARIOS: readonly PostmortemScenario[] = [INKWELL_EXPORT_POSTMORTEM]

export const findPostmortemScenario = (id: string): PostmortemScenario | undefined =>
  POSTMORTEM_SCENARIOS.find((scenario) => scenario.id === id)

export const POSTMORTEM_REVIEW_SCENARIOS: readonly PostmortemReviewScenario[] = [
  INKWELL_EXPORT_REVIEW,
]

export const findPostmortemReviewScenario = (id: string): PostmortemReviewScenario | undefined =>
  POSTMORTEM_REVIEW_SCENARIOS.find((scenario) => scenario.id === id)
