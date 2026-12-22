import type { CapacityExercise } from '../types'
import {
  IMAGE_SERVER_EXERCISE,
  PUBSUB_BROKER_EXERCISE,
  TELEMETRY_INGEST_EXERCISE,
} from './exercises'

export { IMAGE_SERVER_EXERCISE, PUBSUB_BROKER_EXERCISE, TELEMETRY_INGEST_EXERCISE }

export const CAPACITY_EXERCISES: readonly CapacityExercise[] = [
  IMAGE_SERVER_EXERCISE,
  PUBSUB_BROKER_EXERCISE,
  TELEMETRY_INGEST_EXERCISE,
]

export function findCapacityExercise(id: string): CapacityExercise | undefined {
  return CAPACITY_EXERCISES.find((exercise) => exercise.id === id)
}
