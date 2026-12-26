import type { PathScenario, PathScenarioSet } from '../types'
import { ACT_TWO_NETPATH } from './actTwoCerts'
import { FOLLOW_THE_PACKET } from './followThePacket'

export { ACT_TWO_NETPATH, FOLLOW_THE_PACKET }

export const PATH_SETS: readonly PathScenarioSet[] = [FOLLOW_THE_PACKET, ACT_TWO_NETPATH]

export const findPathSet = (id: string): PathScenarioSet | undefined =>
  PATH_SETS.find((set) => set.id === id)

export const findPathScenario = (id: string): PathScenario | undefined =>
  PATH_SETS.flatMap((set) => set.scenarios).find((scenario) => scenario.id === id)
