import type { CapacityExercise, CapacityWorkshop } from '../types'
import {
  IMAGE_SERVER_EXERCISE,
  PUBSUB_BROKER_EXERCISE,
  TELEMETRY_INGEST_EXERCISE,
} from './exercises'
import { IMAGE_SERVER_WORKSHOP, WEEK_25_IMAGE_SERVER_EXERCISE } from './week25'

export {
  IMAGE_SERVER_EXERCISE,
  IMAGE_SERVER_WORKSHOP,
  PUBSUB_BROKER_EXERCISE,
  TELEMETRY_INGEST_EXERCISE,
  WEEK_25_IMAGE_SERVER_EXERCISE,
}

export const CAPACITY_EXERCISES: readonly CapacityExercise[] = [
  IMAGE_SERVER_EXERCISE,
  PUBSUB_BROKER_EXERCISE,
  TELEMETRY_INGEST_EXERCISE,
  WEEK_25_IMAGE_SERVER_EXERCISE,
]

export const CAPACITY_WORKSHOPS: readonly CapacityWorkshop[] = [IMAGE_SERVER_WORKSHOP]

export function findCapacityExercise(id: string): CapacityExercise | undefined {
  return CAPACITY_EXERCISES.find((exercise) => exercise.id === id)
}

export function findCapacityWorkshop(id: string): CapacityWorkshop | undefined {
  return CAPACITY_WORKSHOPS.find((workshop) => workshop.id === id)
}
