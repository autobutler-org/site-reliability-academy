import { describe, expect, expectTypeOf, it } from 'vitest'

import { exerciseId } from './__fixtures__/sampleCourse'
import { alertDetails, alertId, learnerMessage, supportLead } from './__fixtures__/sampleIncident'
import { integers, strings, uint32s } from './__fixtures__/samples'
import {
  notStarted,
  replay,
  transition,
  type Alert as DomainAlert,
  type AlertDetails,
  type AttemptEvent,
  type AttemptState as DomainAttemptState,
  type Message as DomainMessage,
  type RestartPolicy as DomainRestartPolicy,
  type Sender as DomainSender,
  type StatusPageUpdate as DomainStatusPageUpdate,
} from './attempt'
import {
  AlertListResponseSchema,
  ApiErrorSchema,
  AttemptSchema,
  AttemptStateSchema,
  IngestAlertmanagerRequestSchema,
  MeResponseSchema,
  PostRoomMessageRequestSchema,
  RunnerReportRequestSchema,
  RunnerTokenResponseSchema,
  SilenceAlertRequestSchema,
  StartAttemptRequestSchema,
  SubmitAttemptRequestSchema,
  WireErrorSchema,
  type Alert as ContractAlert,
  type AlertId as ContractAlertId,
  type ApiError,
  type AttemptId as ContractAttemptId,
  type AttemptState as ContractAttemptState,
  type ExerciseId as ContractExerciseId,
  type Grade as ContractGrade,
  type LearnerId as ContractLearnerId,
  type Message as ContractMessage,
  type MessageId as ContractMessageId,
  type Pressure as ContractPressure,
  type RestartPolicy as ContractRestartPolicy,
  type Seed as ContractSeed,
  type Sender as ContractSender,
  type StakeholderId as ContractStakeholderId,
  type StatusPageUpdate as ContractStatusPageUpdate,
  type WireError,
} from './contract'
import type { Grade as DomainGrade, Pressure as DomainPressure } from './course'
import type {
  AlertId as DomainAlertId,
  AttemptId as DomainAttemptId,
  ExerciseId as DomainExerciseId,
  LearnerId as DomainLearnerId,
  MessageId as DomainMessageId,
  Seed as DomainSeed,
  StakeholderId as DomainStakeholderId,
} from './ids'
import { getOrElse } from './result'

describe('wire contract compatibility with domain types', () => {
  it('matches the domain ids, course grades, and attempt state types', () => {
    expectTypeOf<ContractLearnerId>().toEqualTypeOf<DomainLearnerId>()
    expectTypeOf<ContractExerciseId>().toEqualTypeOf<DomainExerciseId>()
    expectTypeOf<ContractAttemptId>().toEqualTypeOf<DomainAttemptId>()
    expectTypeOf<ContractSeed>().toEqualTypeOf<DomainSeed>()
    expectTypeOf<ContractPressure>().toEqualTypeOf<DomainPressure>()
    expectTypeOf<ContractGrade>().toEqualTypeOf<DomainGrade>()
    expectTypeOf<ContractRestartPolicy>().toExtend<DomainRestartPolicy>()
    expectTypeOf<DomainRestartPolicy>().toExtend<ContractRestartPolicy>()
    expectTypeOf<ContractAlertId>().toEqualTypeOf<DomainAlertId>()
    expectTypeOf<ContractMessageId>().toEqualTypeOf<DomainMessageId>()
    expectTypeOf<ContractStakeholderId>().toEqualTypeOf<DomainStakeholderId>()
    expectTypeOf<ContractAlert>().toExtend<DomainAlert>()
    expectTypeOf<DomainAlert>().toExtend<ContractAlert>()
    expectTypeOf<ContractAlert['status']>().toEqualTypeOf<DomainAlert['status']>()
    expectTypeOf<ContractAlert['severity']>().toEqualTypeOf<AlertDetails['severity']>()
    expectTypeOf<ContractAlert['source']>().toEqualTypeOf<AlertDetails['source']>()
    expectTypeOf<ContractSender>().toEqualTypeOf<DomainSender>()
    expectTypeOf<ContractStatusPageUpdate>().toEqualTypeOf<DomainStatusPageUpdate>()
    expectTypeOf<ContractMessage>().toEqualTypeOf<DomainMessage>()
    expectTypeOf<ContractAttemptState>().toExtend<DomainAttemptState>()
    expectTypeOf<DomainAttemptState>().toExtend<ContractAttemptState>()
  })
})

describe('wire contract laws, over many inputs', () => {
  const jsonRoundTrip = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

  const policies: readonly DomainRestartPolicy[] = [
    { pressure: 'practice' },
    { pressure: 'module_final' },
    { pressure: 'act_final', restartLimit: 2 },
  ]

  const pick = <T>(first: T, rest: readonly T[], n: number): T =>
    [first, ...rest][Math.abs(n) % (rest.length + 1)] ?? first

  const eventFrom = (n: number, at: number): AttemptEvent => {
    const variant = pick('variant-a', ['variant-b', 'variant-c'], n >> 3)
    const alert = `alert-${Math.abs(n) % 3}`
    return pick<AttemptEvent>(
      { type: 'started', at },
      [
        { type: 'restarted', at, variant },
        { type: 'alert_fired', at, alert: alertDetails(alert, `Alert${Math.abs(n)}`) },
        {
          type: 'message_posted',
          at,
          message:
            n % 3 === 0
              ? { ...learnerMessage(`message-${at}`, `note ${n}`), sender: supportLead }
              : {
                  ...learnerMessage(`message-${at}`, `note ${n}`),
                  statusUpdate: { status: n % 2 === 0 ? 'investigating' : 'monitoring' },
                },
        },
        { type: 'alert_acknowledged', at, alertId: alertId(alert) },
        { type: 'alert_silenced', at, alertId: alertId(alert), until: at + 60_000 },
        { type: 'alert_resolved', at, alertId: alertId(alert) },
        { type: 'alert_fired', at, alert: { ...alertDetails(alert), source: 'alertmanager' } },
        { type: 'submitted', at },
        { type: 'graded', at, outcome: n % 2 === 0 ? 'passed' : 'failed' },
      ],
      n
    )
  }

  const generatedStates: readonly DomainAttemptState[] = Array.from({ length: 200 }, (_, seed) => {
    const policy = policies[seed % policies.length] ?? { pressure: 'practice' }
    const initial: DomainAttemptState = {
      ...notStarted(exerciseId(`ex-${seed}`), policy, 'variant-a'),
      restarts: seed % 4,
    }
    if (seed % 10 === 0) return initial
    const offered = integers(seed)
      .slice(0, 1 + (seed % 25))
      .map((n, index) => eventFrom(n, index + 1))
    return [{ type: 'started', at: 0 } as const, ...offered].reduce<DomainAttemptState>(
      (current, event) => getOrElse(() => current)(transition(current, event)),
      initial
    )
  })

  it('round-trips every generated attempt state across all statuses and policies through JSON', () => {
    const statuses = new Set(generatedStates.map((state) => state.status))
    expect(statuses).toEqual(
      new Set(['not_started', 'running', 'submitted', 'graded', 'abandoned'])
    )

    generatedStates.forEach((state, index) => {
      const parsedState = AttemptStateSchema.safeParse(jsonRoundTrip(state))
      expect(parsedState.success).toBe(true)
      if (parsedState.success) {
        expect(parsedState.data).toEqual(state)
      }

      const attempt = { id: `attempt-${index + 1}`, state }
      const parsedAttempt = AttemptSchema.safeParse(jsonRoundTrip(attempt))
      expect(parsedAttempt.success).toBe(true)
      if (parsedAttempt.success) {
        expect(parsedAttempt.data).toEqual(attempt)
      }

      const replayed = replay(state, [])
      expect(replayed.kind).toBe('ok')
    })
  })

  it('round-trips the alerts and messages the generated states hold, in every alert status', () => {
    const alerts = generatedStates.flatMap((state) =>
      state.status === 'not_started' ? [] : state.alerts
    )
    const messages = generatedStates.flatMap((state) =>
      state.status === 'not_started' ? [] : state.messages
    )
    expect(new Set(alerts.map((alert) => alert.status))).toEqual(
      new Set(['firing', 'acknowledged', 'silenced', 'resolved'])
    )
    expect(new Set(alerts.map((alert) => alert.source))).toEqual(
      new Set(['scripted', 'alertmanager'])
    )
    expect(new Set(messages.map((message) => message.sender.kind))).toEqual(
      new Set(['learner', 'stakeholder'])
    )
    expect(messages.some((message) => message.statusUpdate !== undefined)).toBe(true)

    const parsed = AlertListResponseSchema.safeParse(jsonRoundTrip({ alerts }))
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data).toEqual({ alerts })
  })

  it('round-trips generated alert, room and runner payloads through JSON', () => {
    const reasons = strings(48)
    const numbers = uint32s(49)

    reasons.forEach((text, index) => {
      const n = numbers[index] ?? 0
      const reason = `r${text.trim()}`

      const silence = { durationMs: 1 + (n % 86_400_000), reason }
      expect(SilenceAlertRequestSchema.safeParse(jsonRoundTrip(silence))).toEqual({
        success: true,
        data: silence,
      })

      const post =
        index % 2 === 0
          ? { body: reason }
          : {
              body: reason,
              statusUpdate: {
                status: pick('investigating' as const, ['identified', 'monitoring', 'resolved'], n),
              },
            }
      expect(PostRoomMessageRequestSchema.safeParse(jsonRoundTrip(post))).toEqual({
        success: true,
        data: post,
      })

      const token = { token: reason, attemptId: `attempt-${index}`, expiresAt: n }
      expect(RunnerTokenResponseSchema.safeParse(jsonRoundTrip(token))).toEqual({
        success: true,
        data: token,
      })

      const report = {
        observedAt: n,
        symptoms: Array.from({ length: index % 5 }, (_, offset) => ({
          id: `symptom-${index}-${offset}`,
          state: pick('present' as const, ['absent', 'unknown'], n + offset),
        })),
      }
      expect(RunnerReportRequestSchema.safeParse(jsonRoundTrip(report))).toEqual({
        success: true,
        data: report,
      })
      expect(
        RunnerReportRequestSchema.safeParse(jsonRoundTrip({ ...report, [reason]: text })).success
      ).toBe(false)

      const webhook = {
        version: '4' as const,
        status: index % 2 === 0 ? ('firing' as const) : ('resolved' as const),
        alerts: [
          {
            status: index % 2 === 0 ? ('firing' as const) : ('resolved' as const),
            labels: { alertname: reason },
            annotations: { summary: text },
            startsAt: '2026-12-23T09:00:00Z',
            endsAt: '2026-12-23T09:30:00.123+01:00',
            fingerprint: reason,
          },
        ],
      }
      expect(IngestAlertmanagerRequestSchema.safeParse(jsonRoundTrip(webhook))).toEqual({
        success: true,
        data: webhook,
      })
    })
  })

  it('round-trips generated /me responses and request payloads through JSON', () => {
    const ids = strings(41)
    const names = strings(42)
    const seeds = uint32s(43)
    const notes = strings(44)

    ids.forEach((id, index) => {
      const gradeCount = index % 5
      const grades = Array.from({ length: gradeCount }, (_, offset) => ({
        exerciseId: `ex-${index}-${offset}`,
        outcome: (index + offset) % 2 === 0 ? ('passed' as const) : ('failed' as const),
      }))
      const payload = {
        learner: {
          id,
          displayName: names[index] ?? 'Ada',
          seed: seeds[index] ?? 0,
        },
        grades,
      }
      const parsedMe = MeResponseSchema.safeParse(jsonRoundTrip(payload))
      expect(parsedMe.success).toBe(true)
      if (parsedMe.success) expect(parsedMe.data).toEqual(payload)

      const startRequest = {
        mode: index % 2 === 0 ? ('start' as const) : ('restart' as const),
        ...(index % 3 === 0 ? {} : { variantChoice: pick('same' as const, ['new'], index) }),
        ...(index % 4 === 0 ? {} : { clockMode: pick('timed' as const, ['untimed'], index) }),
      }
      expect(StartAttemptRequestSchema.safeParse(jsonRoundTrip(startRequest))).toMatchObject({
        success: true,
        data: startRequest,
      })

      const submitRequest = { note: index % 3 === 0 ? '' : (notes[index] ?? '') }
      expect(SubmitAttemptRequestSchema.safeParse(jsonRoundTrip(submitRequest))).toMatchObject({
        success: true,
        data: submitRequest,
      })
    })
  })

  it('accepts every generated wire error in both WireErrorSchema and ApiErrorSchema, and isolates client errors', () => {
    const messages = strings(45)
    const numbers = uint32s(46)

    messages.forEach((message, index) => {
      const limit = (numbers[index] ?? 0) % 10
      const wireError: WireError = pick<WireError>(
        { code: 'unauthorized', message },
        [
          { code: 'forbidden', message },
          { code: 'not_found', message },
          { code: 'bad_request', message },
          { code: 'conflict', message },
          { code: 'restart_limit_reached', message, restartLimit: limit },
          { code: 'server_error', message },
        ],
        index
      )

      const parsedWire = WireErrorSchema.safeParse(jsonRoundTrip(wireError))
      expect(parsedWire.success).toBe(true)
      if (parsedWire.success) expect(parsedWire.data).toEqual(wireError)

      const parsedApi = ApiErrorSchema.safeParse(jsonRoundTrip(wireError))
      expect(parsedApi.success).toBe(true)
      if (parsedApi.success) expect(parsedApi.data).toEqual(wireError)

      const clientError: ApiError =
        index % 2 === 0
          ? { code: 'network', message }
          : { code: 'invalid_response', status: 400 + (index % 200), message }

      expect(WireErrorSchema.safeParse(jsonRoundTrip(clientError)).success).toBe(false)
      const parsedClient = ApiErrorSchema.safeParse(jsonRoundTrip(clientError))
      expect(parsedClient.success).toBe(true)
      if (parsedClient.success) expect(parsedClient.data).toEqual(clientError)
    })
  })

  it('rejects malformed generated payloads without throwing', () => {
    integers(47).forEach((n, index) => {
      const negative = -Math.abs(n) - 1
      expect(
        AttemptStateSchema.safeParse({
          ...generatedStates[index],
          restarts: negative,
        }).success
      ).toBe(false)
      expect(
        AttemptStateSchema.safeParse({
          ...generatedStates[index],
          status: `bogus-${index}`,
        }).success
      ).toBe(false)
      expect(
        MeResponseSchema.safeParse({
          learner: { id: `l-${index}`, displayName: 'Ada', seed: negative },
          grades: [],
        }).success
      ).toBe(false)
      expect(
        WireErrorSchema.safeParse({
          code: 'restart_limit_reached',
          message: 'limit',
          restartLimit: negative,
        }).success
      ).toBe(false)
    })
  })
})
