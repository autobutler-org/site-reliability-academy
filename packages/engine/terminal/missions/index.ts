import type { Mission } from '../types'
import { ACT2_ONCALL_CAPSTONE } from './act2OncallCapstone'
import { API_PAYLOAD_TRIAGE } from './apiPayloadTriage'
import { AUTOMATION_GUARDRAIL } from './automationGuardrail'
import { CERT_BUNDLE_ROTATE } from './certBundleRotate'
import { CONFIG_BAD_LINE } from './configBadLine'
import { CONFIG_HUNT } from './configHunt'
import { DISK_FULL } from './diskFull'
import { DISK_STILL_FULL } from './diskStillFull'
import { GIT_LOST_WORK } from './gitLostWork'
import { GIT_WHAT_CHANGED } from './gitWhatChanged'
import { LOG_AGGREGATE_TOP } from './logAggregateTop'
import { LOG_ONE_REQUEST } from './logOneRequest'
import { LOG_WHAT_BROKE } from './logWhatBroke'
import { NIGHTLY_RESTART_RUNBOOK } from './nightlyRestartRunbook'
import { ONCALL_ROTATION_AUDIT } from './oncallRotationAudit'
import { PORT_TAKEN } from './portTaken'
import { RELOAD_WITHOUT_RESTART } from './reloadWithoutRestart'
import { RUNAWAY_JOB } from './runawayJob'
import { RUNAWAY_REMEDIATOR } from './runawayRemediator'
import { RUNBOOK_VERIFY } from './runbookVerify'
import { TOO_MANY_OPEN_FILES } from './tooManyOpenFiles'

export {
  ACT2_ONCALL_CAPSTONE,
  API_PAYLOAD_TRIAGE,
  AUTOMATION_GUARDRAIL,
  CERT_BUNDLE_ROTATE,
  CONFIG_BAD_LINE,
  CONFIG_HUNT,
  DISK_FULL,
  DISK_STILL_FULL,
  GIT_LOST_WORK,
  GIT_WHAT_CHANGED,
  LOG_AGGREGATE_TOP,
  LOG_ONE_REQUEST,
  LOG_WHAT_BROKE,
  NIGHTLY_RESTART_RUNBOOK,
  ONCALL_ROTATION_AUDIT,
  PORT_TAKEN,
  RELOAD_WITHOUT_RESTART,
  RUNAWAY_JOB,
  RUNAWAY_REMEDIATOR,
  RUNBOOK_VERIFY,
  TOO_MANY_OPEN_FILES,
}

export const SHELL_MISSIONS: readonly Mission[] = [
  CONFIG_HUNT,
  LOG_WHAT_BROKE,
  LOG_ONE_REQUEST,
  CONFIG_BAD_LINE,
  RUNBOOK_VERIFY,
  NIGHTLY_RESTART_RUNBOOK,
  LOG_AGGREGATE_TOP,
  API_PAYLOAD_TRIAGE,
  AUTOMATION_GUARDRAIL,
  RUNAWAY_REMEDIATOR,
  ONCALL_ROTATION_AUDIT,
  CERT_BUNDLE_ROTATE,
  ACT2_ONCALL_CAPSTONE,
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
