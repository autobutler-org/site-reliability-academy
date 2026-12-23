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
import {
  ADD_REPLICA_BREAKS_QUORUM,
  ON_CALL_FAILURE_MODELS,
  SHARED_NODE_POOL_OUTAGE,
} from './week24'

export {
  ADD_REPLICA_BREAKS_QUORUM,
  ASYNC_FAILOVER_DATA_LOSS,
  EVEN_SPLIT_NO_QUORUM,
  FAILURE_MODEL_SET,
  LEADERLESS_STALE_READ,
  MAJORITY_KEEPS_SERVING,
  ON_CALL_FAILURE_MODELS,
  SHARED_NODE_POOL_OUTAGE,
  STRICT_QUORUM_BLOCKS_STALE,
  UNQUORUMED_SPLIT_BRAIN,
}

export const FAILURE_SCENARIO_SETS: readonly FailureScenarioSet[] = [
  FAILURE_MODEL_SET,
  ON_CALL_FAILURE_MODELS,
]

export function findFailureScenarioSet(id: string): FailureScenarioSet | undefined {
  return FAILURE_SCENARIO_SETS.find((set) => set.id === id)
}

export function findFailureScenario(id: string): FailureScenario | undefined {
  for (const set of FAILURE_SCENARIO_SETS) {
    const match = set.scenarios.find((scenario) => scenario.id === id)
    if (match) return match
  }
  return undefined
}
