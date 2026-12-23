import type { AlertDetails, PostedMessage, Sender } from '../attempt'
import { pipe } from '../fn'
import {
  parseAlertId,
  parseMessageId,
  parseStakeholderId,
  type AlertId,
  type MessageId,
  type StakeholderId,
} from '../ids'
import type { ParseIssue } from '../parse'
import { getOrElse, type Result } from '../result'

const valid = <T>(parsed: Result<T, readonly ParseIssue[]>): T =>
  pipe(
    parsed,
    getOrElse((issues: readonly ParseIssue[]): T => {
      // eslint-disable-next-line no-restricted-syntax -- an id this fixture spells wrong is a bug in the fixture
      throw new Error(`Bad sample id: ${JSON.stringify(issues)}`)
    })
  )

export const alertId = (raw: string): AlertId => valid(parseAlertId(raw))

export const messageId = (raw: string): MessageId => valid(parseMessageId(raw))

export const stakeholderId = (raw: string): StakeholderId => valid(parseStakeholderId(raw))

export const alertDetails = (id: string, name = 'HighErrorRate'): AlertDetails => ({
  id: alertId(id),
  name,
  labels: { alertname: name, service: 'checkout' },
  annotations: {
    summary: `${name} on checkout`,
    description: 'More than 5% of checkout requests have failed for 10 minutes.',
  },
  severity: 'critical',
  source: 'scripted',
})

export const supportLead: Sender = {
  kind: 'stakeholder',
  id: stakeholderId('support-lead'),
  name: 'Priya',
  role: 'Support lead',
}

export const learnerMessage = (id: string, body: string): PostedMessage => ({
  id: messageId(id),
  sender: { kind: 'learner' },
  body,
})
