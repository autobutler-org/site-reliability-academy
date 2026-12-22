import type { FailureScenario, FailureScenarioSet } from '../types'
import {
  ASYNC_FAILOVER_DATA_LOSS,
  EVEN_SPLIT_NO_QUORUM,
  FAILURE_MODEL_SET,
  LEADERLESS_STALE_READ,
  MAJORITY_KEEPS_SERVING,
  STRICT_QUORUM_BLOCKS_STALE,
  UNQUORUMED_SPLIT_BRAIN,
} from './failureModels'

export {
  ASYNC_FAILOVER_DATA_LOSS,
  EVEN_SPLIT_NO_QUORUM,
  FAILURE_MODEL_SET,
  LEADERLESS_STALE_READ,
  MAJORITY_KEEPS_SERVING,
  STRICT_QUORUM_BLOCKS_STALE,
  UNQUORUMED_SPLIT_BRAIN,
}

export const FAILURE_SCENARIO_SETS: readonly FailureScenarioSet[] = [FAILURE_MODEL_SET]

export function findFailureScenarioSet(id: string): FailureScenarioSet | undefined {
  return FAILURE_SCENARIO_SETS.find((set) => set.id === id)
}

export function findFailureScenario(id: string): FailureScenario | undefined {
  return FAILURE_MODEL_SET.scenarios.find((scenario) => scenario.id === id)
}
