import type { Mission } from '../types'
import { CONFIG_BAD_LINE } from './configBadLine'
import { CONFIG_HUNT } from './configHunt'
import { DISK_FULL } from './diskFull'
import { DISK_STILL_FULL } from './diskStillFull'
import { GIT_LOST_WORK } from './gitLostWork'
import { GIT_WHAT_CHANGED } from './gitWhatChanged'
import { LOG_ONE_REQUEST } from './logOneRequest'
import { LOG_WHAT_BROKE } from './logWhatBroke'
import { PORT_TAKEN } from './portTaken'
import { RELOAD_WITHOUT_RESTART } from './reloadWithoutRestart'
import { RUNAWAY_JOB } from './runawayJob'
import { TOO_MANY_OPEN_FILES } from './tooManyOpenFiles'

export {
  CONFIG_BAD_LINE,
  CONFIG_HUNT,
  DISK_FULL,
  DISK_STILL_FULL,
  GIT_LOST_WORK,
  GIT_WHAT_CHANGED,
  LOG_ONE_REQUEST,
  LOG_WHAT_BROKE,
  PORT_TAKEN,
  RELOAD_WITHOUT_RESTART,
  RUNAWAY_JOB,
  TOO_MANY_OPEN_FILES,
}

export const SHELL_MISSIONS: readonly Mission[] = [
  CONFIG_HUNT,
  LOG_WHAT_BROKE,
  LOG_ONE_REQUEST,
  CONFIG_BAD_LINE,
]

export const LINUX_MISSIONS: readonly Mission[] = [
  DISK_FULL,
  DISK_STILL_FULL,
  PORT_TAKEN,
  RELOAD_WITHOUT_RESTART,
  RUNAWAY_JOB,
  TOO_MANY_OPEN_FILES,
  GIT_WHAT_CHANGED,
  GIT_LOST_WORK,
]

export const MISSIONS: readonly Mission[] = [...SHELL_MISSIONS, ...LINUX_MISSIONS]

export const findMission = (id: string): Mission | undefined =>
  MISSIONS.find((mission) => mission.id === id)
