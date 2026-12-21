import type { PathScenarioSet } from '../types'
import { FOLLOW_THE_PACKET } from './followThePacket'

export { FOLLOW_THE_PACKET }

export const PATH_SETS: readonly PathScenarioSet[] = [FOLLOW_THE_PACKET]

export const findPathSet = (id: string): PathScenarioSet | undefined =>
  PATH_SETS.find((set) => set.id === id)
