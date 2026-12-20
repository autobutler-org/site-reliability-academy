import type { Mission } from '../types'
import { CONFIG_BAD_LINE } from './configBadLine'
import { CONFIG_HUNT } from './configHunt'
import { LOG_ONE_REQUEST } from './logOneRequest'
import { LOG_WHAT_BROKE } from './logWhatBroke'

export { CONFIG_BAD_LINE, CONFIG_HUNT, LOG_ONE_REQUEST, LOG_WHAT_BROKE }

export const MISSIONS: readonly Mission[] = [
  CONFIG_HUNT,
  LOG_WHAT_BROKE,
  LOG_ONE_REQUEST,
  CONFIG_BAD_LINE,
]

export const findMission = (id: string): Mission | undefined =>
  MISSIONS.find((mission) => mission.id === id)
