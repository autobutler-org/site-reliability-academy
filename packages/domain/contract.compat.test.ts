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
  ActReviewSummarySchema,
  AlertListResponseSchema,
  ApiErrorSchema,
  AttemptSchema,
  AttemptStateSchema,
  BillingPortalResponseSchema,
  CheckoutSessionResponseSchema,
  EntitlementListResponseSchema,
  FavorListResponseSchema,
  GradeRecordListResponseSchema,
  IngestAlertmanagerRequestSchema,
  MeResponseSchema,
  PostmortemCheckResultSchema,
  PostmortemSubmissionSchema,
  PostRoomMessageRequestSchema,
  PreventionStatusSchema,
  RematchRecordSchema,
  RunnerReportRequestSchema,
  RunnerTokenResponseSchema,
  SessionSchema,
  SignedPlaybackResponseSchema,
  SilenceAlertRequestSchema,
  StartAttemptRequestSchema,
  SubmitAttemptRequestSchema,
  VideoManifestResponseSchema,
  WireErrorSchema,
  type ActId as ContractActId,
  type Alert as ContractAlert,
  type AlertId as ContractAlertId,
  type ApiError,
  type AttemptId as ContractAttemptId,
  type AttemptState as ContractAttemptState,
  type ExerciseId as ContractExerciseId,
  type Capability as ContractCapability,
  type Entitlement as ContractEntitlement,
  type FavorId as ContractFavorId,
  type FavorOutcome as ContractFavorOutcome,
  type FavorRecord as ContractFavorRecord,
  type Grade as ContractGrade,
  type GradeRecord,
  type LearnerId as ContractLearnerId,
  type LectureId as ContractLectureId,
  type Outcome,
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
import { canAccess, type Capability, type Entitlement } from './entitlements'
import type { FavorId, FavorOutcome, FavorRecord } from './favors'
import type {
  ActId as DomainActId,
  AlertId as DomainAlertId,
  AttemptId as DomainAttemptId,
  ExerciseId as DomainExerciseId,
  LearnerId as DomainLearnerId,
  LectureId as DomainLectureId,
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

describe('wire contract compatibility with the platform domain types', () => {
  it('matches the domain act and lecture ids, entitlements and favors', () => {
    expectTypeOf<ContractActId>().toEqualTypeOf<DomainActId>()
    expectTypeOf<ContractLectureId>().toEqualTypeOf<DomainLectureId>()
    expectTypeOf<ContractCapability>().toEqualTypeOf<Capability>()
    expectTypeOf<ContractEntitlement>().toEqualTypeOf<Entitlement>()
    expectTypeOf<ContractFavorId>().toEqualTypeOf<FavorId>()
    expectTypeOf<ContractFavorOutcome>().toEqualTypeOf<FavorOutcome>()
    expectTypeOf<ContractFavorRecord>().toEqualTypeOf<FavorRecord>()
  })

  it('keeps a grade record readable as a grade, and a favor readable as neither', () => {
    expectTypeOf<Extract<GradeRecord, { readonly exerciseId: unknown }>>().toExtend<DomainGrade>()
    expectTypeOf<GradeRecord['outcome']>().toEqualTypeOf<Outcome>()
    expectTypeOf<ContractFavorRecord>().not.toExtend<DomainGrade>()
    expectTypeOf<ContractFavorRecord>().not.toExtend<GradeRecord>()
    expectTypeOf<Extract<ContractFavorOutcome, Outcome>>().toEqualTypeOf<never>()
    expectTypeOf<GradeRecord['component']>().toEqualTypeOf<
      'lecture_quiz' | 'exercise' | 'outage' | 'postmortem' | 'prevention'
    >()
  })
})

describe('platform wire contract laws, over many inputs', () => {
  const jsonRoundTrip = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

  const pick = <T>(first: T, rest: readonly T[], n: number): T =>
    [first, ...rest][Math.abs(n) % (rest.length + 1)] ?? first

  const texts = strings(51)
  const numbers = uint32s(52)
  const sha = (n: number): string => n.toString(16).padStart(8, '0').repeat(5)

  it('round-trips generated sessions, grade records and act reviews through JSON', () => {
    texts.forEach((text, index) => {
      const n = numbers[index] ?? 0
      const name = `n${text.trim()}`

      const session = {
        learner: { id: name, displayName: name, seed: n },
        github: { id: n + 1, login: name, avatarUrl: `https://avatars.example.test/u/${n}` },
        fork:
          index % 2 === 0
            ? { status: 'not_connected' as const }
            : { status: 'connected' as const, repo: `learner-${index}/sra-labs`, lastSyncedAt: n },
        csrf: { token: name, headerName: 'X-CSRF-Token', expiresAt: n },
        expiresAt: n,
      }
      expect(SessionSchema.safeParse(jsonRoundTrip(session))).toEqual({
        success: true,
        data: session,
      })

      const graded = {
        outcome: pick('passed' as const, ['failed'], n),
        gradedBy: pick('api' as const, ['human'], n >> 1),
        gradedAt: n,
        ...(index % 3 === 0 ? {} : { commitSha: sha(n) }),
        ...(index % 4 === 0
          ? {}
          : {
              errorBudget: {
                sloTarget: 0.999,
                timeToDetectMs: n % 600_000,
                timeToMitigateMs: n % 3_600_000,
                budgetSpentPercent: (n % 30_000) / 100,
                budgetRemainingMs: n % 2_419_200,
              },
            }),
      }
      const grades = [
        { ...graded, component: 'lecture_quiz' as const, lectureId: `lecture-${index}` },
        {
          ...graded,
          component: pick('exercise' as const, ['outage', 'postmortem', 'prevention'], n),
          exerciseId: `ex-${index}`,
        },
      ]
      expect(GradeRecordListResponseSchema.safeParse(jsonRoundTrip({ grades }))).toEqual({
        success: true,
        data: { grades },
      })

      const review = {
        actId: `act-${index}`,
        outagesReviewed: index % 14,
        meanTimeToDetectMs: n % 600_000,
        meanTimeToMitigateMs: n % 3_600_000,
        pagesTaken: n % 200,
        budgetSpentPercent: (n % 100_000) / 100,
        toilHours: (n % 400) / 4,
      }
      expect(ActReviewSummarySchema.safeParse(jsonRoundTrip(review))).toEqual({
        success: true,
        data: review,
      })
    })
  })

  it('round-trips generated postmortems, rematches and prevention statuses through JSON', () => {
    texts.forEach((text, index) => {
      const n = numbers[index] ?? 0

      const postmortem = {
        summary: text,
        impact: index % 5 === 0 ? '' : text,
        timeline: Array.from({ length: index % 4 }, (_, offset) => ({
          at: n + offset,
          description: `${text} ${offset}`,
        })),
        contributingFactors: Array.from({ length: index % 3 }, () => text),
        actionItems: Array.from({ length: index % 3 }, () => ({ description: text })),
        ...(index % 2 === 0 ? {} : { commitSha: sha(n) }),
      }
      expect(PostmortemSubmissionSchema.safeParse(jsonRoundTrip(postmortem))).toEqual({
        success: true,
        data: postmortem,
      })

      const checked = {
        attemptId: `attempt-${index}`,
        checkedAt: n,
        outcome: pick('passed' as const, ['failed'], n),
        checks: Array.from({ length: index % 6 }, (_, offset) => ({
          id: `check-${offset}`,
          passed: (n + offset) % 2 === 0,
          message: `m${text}`,
        })),
      }
      expect(PostmortemCheckResultSchema.safeParse(jsonRoundTrip(checked))).toEqual({
        success: true,
        data: checked,
      })

      const rematch = {
        attemptId: `attempt-${index}`,
        submittedAt: n,
        comparison: { whereAiWasFaster: text, whereAiWasWrong: text },
      }
      expect(RematchRecordSchema.safeParse(jsonRoundTrip(rematch))).toEqual({
        success: true,
        data: rematch,
      })

      const replayed = { exerciseId: `ex-${index}`, commitSha: sha(n), submittedAt: n }
      const prevention = pick<unknown>(
        { exerciseId: `ex-${index}`, status: 'not_submitted' },
        [
          { ...replayed, status: 'pending' },
          { ...replayed, status: 'caught', verifiedAt: n + 1 },
          { ...replayed, status: 'missed', verifiedAt: n + 1 },
        ],
        index
      )
      expect(PreventionStatusSchema.safeParse(jsonRoundTrip(prevention))).toEqual({
        success: true,
        data: prevention,
      })
    })
  })

  it('round-trips generated favors, video manifests and entitlements, and agrees with canAccess', () => {
    texts.forEach((text, index) => {
      const n = numbers[index] ?? 0
      const name = `n${text.trim()}`

      const favors = Array.from({ length: index % 4 }, (_, offset) => ({
        id: `favor-${index}-${offset}`,
        attemptId: `attempt-${index}`,
        coworkerId: name,
        ask: name,
        outcome: pick('ignored' as const, ['declined_well', 'helped', 'taught'], n + offset),
        recordedAt: n,
      }))
      expect(FavorListResponseSchema.safeParse(jsonRoundTrip({ favors }))).toEqual({
        success: true,
        data: { favors },
      })

      const entries = [
        { kind: 'brief' as const, lectureId: `lecture-${index}-a` },
        {
          kind: 'video' as const,
          lectureId: `lecture-${index}-b`,
          durationMs: 1 + (n % 3_600_000),
          chapters: Array.from({ length: index % 5 }, (_, offset) => ({
            title: name,
            startMs: offset * 60_000,
          })),
          captionsUrl: `https://video.example.test/${index}/captions.vtt`,
          transcriptUrl: `https://video.example.test/${index}/transcript.md`,
        },
      ]
      expect(VideoManifestResponseSchema.safeParse(jsonRoundTrip({ entries }))).toEqual({
        success: true,
        data: { entries },
      })

      const signed = {
        lectureId: `lecture-${index}-b`,
        url: `https://video.example.test/${index}/playlist.m3u8?expires=${n}`,
        expiresAt: n,
      }
      expect(SignedPlaybackResponseSchema.safeParse(jsonRoundTrip(signed))).toEqual({
        success: true,
        data: signed,
      })

      const entitlements = [
        index % 2 === 0
          ? { capability: name, grantedAt: n }
          : { capability: name, grantedAt: n, expiresAt: n + 1_000 },
      ]
      const parsed = EntitlementListResponseSchema.safeParse(jsonRoundTrip({ entitlements }))
      expect(parsed).toEqual({ success: true, data: { entitlements } })
      if (parsed.success) {
        expect(canAccess(parsed.data.entitlements, name, n)).toBe(true)
        expect(canAccess(parsed.data.entitlements, name, n - 1)).toBe(false)
        expect(canAccess(parsed.data.entitlements, name, n + 1_000)).toBe(index % 2 === 0)
      }

      const redirect = { url: `https://billing.example.test/${index}` }
      expect(CheckoutSessionResponseSchema.safeParse(jsonRoundTrip(redirect))).toEqual({
        success: true,
        data: redirect,
      })
      expect(
        BillingPortalResponseSchema.safeParse(jsonRoundTrip({ ...redirect, [name]: text })).success
      ).toBe(false)
    })
  })

  it('rejects malformed generated platform payloads without throwing', () => {
    integers(53).forEach((n, index) => {
      const negative = -Math.abs(n) - 1
      expect(
        GradeRecordListResponseSchema.safeParse({
          grades: [
            {
              component: `bogus-${index}`,
              exerciseId: `ex-${index}`,
              outcome: 'passed',
              gradedBy: 'api',
              gradedAt: 0,
            },
          ],
        }).success
      ).toBe(false)
      expect(
        ActReviewSummarySchema.safeParse({
          actId: `act-${index}`,
          outagesReviewed: negative,
          meanTimeToDetectMs: 0,
          meanTimeToMitigateMs: 0,
          pagesTaken: 0,
          budgetSpentPercent: 0,
          toilHours: 0,
        }).success
      ).toBe(false)
      expect(
        FavorListResponseSchema.safeParse({ favors: [{ id: `favor-${index}`, outcome: 'passed' }] })
          .success
      ).toBe(false)
      expect(
        SignedPlaybackResponseSchema.safeParse({
          lectureId: `lecture-${index}`,
          url: `ftp://video.example.test/${index}`,
          expiresAt: 0,
        }).success
      ).toBe(false)
      expect(PreventionStatusSchema.safeParse({ status: `bogus-${index}` }).success).toBe(false)
    })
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
