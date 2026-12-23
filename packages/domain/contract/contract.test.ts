import { describe, expect, it } from 'vitest'

import {
  AlertIdSchema,
  AlertListResponseSchema,
  AlertSchema,
  ApiErrorSchema,
  AttemptIdSchema,
  AttemptSchema,
  AttemptStateSchema,
  ExerciseIdSchema,
  GradeSchema,
  IngestAlertmanagerRequestSchema,
  IngestAlertmanagerResponseSchema,
  LearnerIdSchema,
  LearnerSchema,
  MeResponseSchema,
  MessageIdSchema,
  MessageSchema,
  PostRoomMessageRequestSchema,
  RestartPolicySchema,
  RunnerReportRequestSchema,
  RunnerReportResponseSchema,
  RunnerTokenResponseSchema,
  SeedSchema,
  SilenceAlertRequestSchema,
  StakeholderIdSchema,
  StatusPageUpdateSchema,
  StartAttemptRequestSchema,
  SubmitAttemptRequestSchema,
  WireErrorSchema,
} from './index'

const assigned = {
  exerciseId: 'outage-1-1',
  policy: { pressure: 'module_final' as const },
  variant: 'variant-a',
  restarts: 0,
}

const firing = {
  id: 'alert-1',
  name: 'HighErrorRate',
  labels: { alertname: 'HighErrorRate', service: 'checkout' },
  annotations: { summary: 'Checkout is failing', description: '5% of requests fail' },
  severity: 'critical',
  status: 'firing',
  source: 'scripted',
  firedAt: 1_700_000_001_000,
}

const learnerMessage = {
  id: 'message-1',
  at: 1_700_000_002_000,
  sender: { kind: 'learner' },
  body: 'checking pods',
}

const begun = {
  ...assigned,
  startedAt: 1_700_000_000_000,
  alerts: [firing],
  messages: [learnerMessage],
}

describe('wire contract ids', () => {
  it('accepts valid ids and seed and rejects invalid ones', () => {
    expect(LearnerIdSchema.safeParse('learner-1').success).toBe(true)
    expect(LearnerIdSchema.safeParse('').success).toBe(false)
    expect(ExerciseIdSchema.safeParse('outage-1-1').success).toBe(true)
    expect(ExerciseIdSchema.safeParse('').success).toBe(false)
    expect(AttemptIdSchema.safeParse('attempt-1').success).toBe(true)
    expect(AttemptIdSchema.safeParse('').success).toBe(false)
    expect(AlertIdSchema.safeParse('alert-1').success).toBe(true)
    expect(AlertIdSchema.safeParse('').success).toBe(false)
    expect(MessageIdSchema.safeParse('message-1').success).toBe(true)
    expect(MessageIdSchema.safeParse('').success).toBe(false)
    expect(StakeholderIdSchema.safeParse('support-lead').success).toBe(true)
    expect(StakeholderIdSchema.safeParse('').success).toBe(false)
    expect(SeedSchema.safeParse(42).success).toBe(true)
    expect(SeedSchema.safeParse(-1).success).toBe(false)
    expect(SeedSchema.safeParse(1.5).success).toBe(false)
  })
})

describe('wire contract attempt schemas', () => {
  it('parses every restart policy variant', () => {
    expect(RestartPolicySchema.safeParse({ pressure: 'practice' }).success).toBe(true)
    expect(RestartPolicySchema.safeParse({ pressure: 'module_final' }).success).toBe(true)
    expect(RestartPolicySchema.safeParse({ pressure: 'act_final', restartLimit: 2 }).success).toBe(
      true
    )
    expect(RestartPolicySchema.safeParse({ pressure: 'act_final', restartLimit: -1 }).success).toBe(
      false
    )
    expect(RestartPolicySchema.safeParse({ pressure: 'exam' }).success).toBe(false)
  })

  it('parses every attempt state variant and rejects malformed states', () => {
    const validStates = [
      { ...assigned, status: 'not_started' },
      { ...begun, status: 'running' },
      { ...begun, status: 'submitted', submittedAt: 1_700_000_010_000 },
      {
        ...begun,
        status: 'graded',
        submittedAt: 1_700_000_010_000,
        gradedAt: 1_700_000_011_000,
        outcome: 'passed',
      },
      {
        ...begun,
        status: 'abandoned',
        abandonedAt: 1_700_000_010_000,
        replacementVariant: 'variant-b',
      },
    ]

    validStates.forEach((state) => {
      expect(AttemptStateSchema.safeParse(state).success).toBe(true)
      expect(AttemptSchema.safeParse({ id: 'attempt-1', state }).success).toBe(true)
    })

    expect(AttemptStateSchema.safeParse({ ...begun, status: 'unknown' }).success).toBe(false)
    expect(AttemptStateSchema.safeParse({ ...begun, status: 'graded' }).success).toBe(false)
    expect(
      AttemptSchema.safeParse({ id: '', state: { ...begun, status: 'running' } }).success
    ).toBe(false)
  })

  it('parses start and submit request payloads', () => {
    expect(StartAttemptRequestSchema.safeParse({ mode: 'start' }).success).toBe(true)
    expect(StartAttemptRequestSchema.safeParse({ mode: 'restart' }).success).toBe(true)
    expect(StartAttemptRequestSchema.safeParse({ mode: 'resume' }).success).toBe(false)
    expect(
      StartAttemptRequestSchema.safeParse({
        mode: 'restart',
        variantChoice: 'same',
        clockMode: 'untimed',
      })
    ).toMatchObject({
      success: true,
      data: { mode: 'restart', variantChoice: 'same', clockMode: 'untimed' },
    })
    expect(
      StartAttemptRequestSchema.safeParse({
        mode: 'start',
        variantChoice: 'new',
        clockMode: 'timed',
      }).success
    ).toBe(true)
    expect(
      StartAttemptRequestSchema.safeParse({ mode: 'start', variantChoice: 'other' }).success
    ).toBe(false)
    expect(
      StartAttemptRequestSchema.safeParse({ mode: 'start', clockMode: 'paused' }).success
    ).toBe(false)

    expect(SubmitAttemptRequestSchema.safeParse({ note: '' }).success).toBe(true)
    expect(SubmitAttemptRequestSchema.safeParse({ note: 'fixed the probe' }).success).toBe(true)
    expect(SubmitAttemptRequestSchema.safeParse({}).success).toBe(false)
  })
})

describe('wire contract alert schemas', () => {
  const acknowledged = { ...firing, status: 'acknowledged', acknowledgedAt: 1_700_000_003_000 }
  const silenced = { ...firing, status: 'silenced', silencedUntil: 1_700_000_900_000 }
  const resolved = { ...firing, status: 'resolved', resolvedAt: 1_700_000_005_000 }

  it('parses an alert in every status, from either source and at every severity', () => {
    const alerts = [
      firing,
      acknowledged,
      silenced,
      { ...silenced, acknowledgedAt: 1_700_000_003_000 },
      resolved,
      { ...resolved, acknowledgedAt: 1_700_000_003_000 },
      { ...firing, source: 'alertmanager', severity: 'warning', labels: {} },
      { ...firing, severity: 'info' },
    ]
    alerts.forEach((alert) => {
      expect(AlertSchema.safeParse(alert)).toMatchObject({ success: true, data: alert })
    })
    expect(AlertListResponseSchema.safeParse({ alerts })).toMatchObject({
      success: true,
      data: { alerts },
    })
  })

  it('rejects an alert whose status lacks the time that status needs', () => {
    expect(AlertSchema.safeParse({ ...firing, status: 'acknowledged' }).success).toBe(false)
    expect(AlertSchema.safeParse({ ...firing, status: 'silenced' }).success).toBe(false)
    expect(AlertSchema.safeParse({ ...firing, status: 'resolved' }).success).toBe(false)
    expect(AlertSchema.safeParse({ ...firing, status: 'pending' }).success).toBe(false)
  })

  it('rejects a malformed alert', () => {
    expect(AlertSchema.safeParse({ ...firing, id: '' }).success).toBe(false)
    expect(AlertSchema.safeParse({ ...firing, name: '' }).success).toBe(false)
    expect(AlertSchema.safeParse({ ...firing, severity: 'page' }).success).toBe(false)
    expect(AlertSchema.safeParse({ ...firing, source: 'pagerduty' }).success).toBe(false)
    expect(AlertSchema.safeParse({ ...firing, labels: { replicas: 3 } }).success).toBe(false)
    expect(AlertSchema.safeParse({ ...firing, annotations: { summary: 'only' } }).success).toBe(
      false
    )
    expect(AlertListResponseSchema.safeParse({ alerts: [{ at: 1, name: 'Old' }] }).success).toBe(
      false
    )
  })

  it('never passes on whether an alert is noise', () => {
    const leaky = [firing, acknowledged, silenced, resolved].map((alert) => ({
      ...alert,
      isNoise: true,
    }))
    leaky.forEach((alert) => {
      const parsed = AlertSchema.safeParse(alert)
      expect(parsed.success).toBe(true)
      expect(parsed.data).not.toHaveProperty('isNoise')
    })
    const list = AlertListResponseSchema.safeParse({ alerts: leaky })
    expect(JSON.stringify(list.data)).not.toContain('isNoise')
    const attempt = AttemptSchema.safeParse({
      id: 'attempt-1',
      state: { ...begun, status: 'running', alerts: leaky },
    })
    expect(attempt.success).toBe(true)
    expect(JSON.stringify(attempt.data)).not.toContain('isNoise')
  })

  it('parses a silence request with a duration and a reason', () => {
    expect(
      SilenceAlertRequestSchema.safeParse({ durationMs: 600_000, reason: ' known flapping ' })
    ).toMatchObject({ success: true, data: { durationMs: 600_000, reason: 'known flapping' } })
    expect(SilenceAlertRequestSchema.safeParse({ durationMs: 0, reason: 'x' }).success).toBe(false)
    expect(SilenceAlertRequestSchema.safeParse({ durationMs: 1.5, reason: 'x' }).success).toBe(
      false
    )
    expect(SilenceAlertRequestSchema.safeParse({ durationMs: 60_000, reason: '  ' }).success).toBe(
      false
    )
    expect(SilenceAlertRequestSchema.safeParse({ durationMs: 60_000 }).success).toBe(false)
  })

  it('parses the webhook Alertmanager sends and keeps only what the academy uses', () => {
    const webhook = {
      version: '4',
      groupKey: '{}:{alertname="HighErrorRate"}',
      truncatedAlerts: 0,
      status: 'firing',
      receiver: 'academy',
      groupLabels: { alertname: 'HighErrorRate' },
      commonLabels: { alertname: 'HighErrorRate', severity: 'critical' },
      commonAnnotations: {},
      externalURL: 'http://alertmanager:9093',
      alerts: [
        {
          status: 'firing',
          labels: { alertname: 'HighErrorRate', severity: 'critical' },
          annotations: { summary: 'Checkout is failing' },
          startsAt: '2026-12-23T09:52:26.739266876+02:00',
          endsAt: '0001-01-01T00:00:00Z',
          generatorURL: 'http://prometheus:9090/graph?g0.expr=up',
          fingerprint: 'c3a1b2d4e5f60718',
        },
        {
          status: 'resolved',
          labels: { alertname: 'DiskFilling' },
          annotations: {},
          startsAt: '2026-12-23T07:00:00Z',
          endsAt: '2026-12-23T07:30:00.5Z',
          generatorURL: '',
          fingerprint: 'aa11bb22cc33dd44',
        },
      ],
    }
    expect(IngestAlertmanagerRequestSchema.safeParse(webhook)).toEqual({
      success: true,
      data: {
        version: '4',
        status: 'firing',
        alerts: [
          {
            status: 'firing',
            labels: { alertname: 'HighErrorRate', severity: 'critical' },
            annotations: { summary: 'Checkout is failing' },
            startsAt: '2026-12-23T09:52:26.739266876+02:00',
            endsAt: '0001-01-01T00:00:00Z',
            fingerprint: 'c3a1b2d4e5f60718',
          },
          {
            status: 'resolved',
            labels: { alertname: 'DiskFilling' },
            annotations: {},
            startsAt: '2026-12-23T07:00:00Z',
            endsAt: '2026-12-23T07:30:00.5Z',
            fingerprint: 'aa11bb22cc33dd44',
          },
        ],
      },
    })

    const [first] = webhook.alerts
    expect(IngestAlertmanagerRequestSchema.safeParse({ ...webhook, version: '3' }).success).toBe(
      false
    )
    expect(
      IngestAlertmanagerRequestSchema.safeParse({ ...webhook, status: 'pending' }).success
    ).toBe(false)
    expect(
      IngestAlertmanagerRequestSchema.safeParse({
        ...webhook,
        alerts: [{ ...first, startsAt: 'yesterday' }],
      }).success
    ).toBe(false)
    expect(
      IngestAlertmanagerRequestSchema.safeParse({
        ...webhook,
        alerts: [{ ...first, fingerprint: '' }],
      }).success
    ).toBe(false)

    expect(IngestAlertmanagerResponseSchema.safeParse({ accepted: 2 }).success).toBe(true)
    expect(IngestAlertmanagerResponseSchema.safeParse({ accepted: -1 }).success).toBe(false)
  })
})

describe('wire contract incident room and status page schemas', () => {
  it('parses a message from every kind of sender', () => {
    const messages = [
      learnerMessage,
      { ...learnerMessage, sender: { kind: 'system' }, body: '' },
      {
        ...learnerMessage,
        sender: { kind: 'stakeholder', id: 'support-lead', name: 'Priya', role: 'Support lead' },
      },
      { ...learnerMessage, statusUpdate: { status: 'investigating' } },
    ]
    messages.forEach((message) => {
      expect(MessageSchema.safeParse(message)).toMatchObject({ success: true, data: message })
    })
  })

  it('rejects a malformed message', () => {
    expect(MessageSchema.safeParse({ at: 1, body: 'old shape' }).success).toBe(false)
    expect(MessageSchema.safeParse({ ...learnerMessage, id: '' }).success).toBe(false)
    expect(MessageSchema.safeParse({ ...learnerMessage, sender: { kind: 'bot' } }).success).toBe(
      false
    )
    expect(
      MessageSchema.safeParse({ ...learnerMessage, sender: { kind: 'stakeholder', id: 'cto' } })
        .success
    ).toBe(false)
    expect(
      MessageSchema.safeParse({ ...learnerMessage, statusUpdate: { status: 'fixed' } }).success
    ).toBe(false)
    expect(MessageSchema.safeParse({ ...learnerMessage, statusUpdate: 'resolved' }).success).toBe(
      false
    )
  })

  it('parses every status page status', () => {
    ;['investigating', 'identified', 'monitoring', 'resolved'].forEach((status) => {
      expect(StatusPageUpdateSchema.safeParse({ status }).success).toBe(true)
    })
    expect(StatusPageUpdateSchema.safeParse({ status: 'degraded' }).success).toBe(false)
    expect(StatusPageUpdateSchema.safeParse({}).success).toBe(false)
  })

  it('parses a room post, with or without a status page update, and never a sender', () => {
    expect(PostRoomMessageRequestSchema.safeParse({ body: ' rolling back ' })).toEqual({
      success: true,
      data: { body: 'rolling back' },
    })
    expect(
      PostRoomMessageRequestSchema.safeParse({
        body: 'A fix is rolling out.',
        statusUpdate: { status: 'monitoring' },
        sender: { kind: 'system' },
      })
    ).toEqual({
      success: true,
      data: { body: 'A fix is rolling out.', statusUpdate: { status: 'monitoring' } },
    })
    expect(PostRoomMessageRequestSchema.safeParse({ body: '   ' }).success).toBe(false)
    expect(PostRoomMessageRequestSchema.safeParse({}).success).toBe(false)
    expect(
      PostRoomMessageRequestSchema.safeParse({ body: 'x', statusUpdate: { status: 'done' } })
        .success
    ).toBe(false)
  })
})

describe('wire contract lab runner schemas', () => {
  const report = {
    observedAt: 1_700_000_004_000,
    symptoms: [
      { id: 'checkout-5xx', state: 'present' },
      { id: 'queue-backlog', state: 'absent' },
      { id: 'dns', state: 'unknown' },
    ],
  }

  it('parses a runner token tied to one attempt and an expiry', () => {
    const token = { token: 'runner-token-1', attemptId: 'attempt-1', expiresAt: 1_700_000_900_000 }
    expect(RunnerTokenResponseSchema.safeParse(token)).toMatchObject({ success: true, data: token })
    expect(RunnerTokenResponseSchema.safeParse({ ...token, token: '' }).success).toBe(false)
    expect(RunnerTokenResponseSchema.safeParse({ ...token, attemptId: '' }).success).toBe(false)
    expect(
      RunnerTokenResponseSchema.safeParse({ token: 'runner-token-1', attemptId: 'attempt-1' })
        .success
    ).toBe(false)
  })

  it('parses a symptom report', () => {
    expect(RunnerReportRequestSchema.safeParse(report)).toEqual({ success: true, data: report })
    expect(RunnerReportRequestSchema.safeParse({ ...report, symptoms: [] }).success).toBe(true)
    expect(RunnerReportResponseSchema.safeParse({ accepted: 3 }).success).toBe(true)
    expect(RunnerReportResponseSchema.safeParse({ accepted: 1.5 }).success).toBe(false)
  })

  it('refuses a report that carries anything but symptom state', () => {
    const refused = [
      { ...report, kubeconfig: 'apiVersion: v1' },
      { ...report, token: 'runner-token-1' },
      { ...report, symptoms: [{ id: 'checkout-5xx', state: 'present', output: 'kubectl get' }] },
      { ...report, symptoms: [{ id: 'password=hunter2', state: 'present' }] },
      { ...report, symptoms: [{ id: 'Checkout 5xx', state: 'present' }] },
      { ...report, symptoms: [{ id: '', state: 'present' }] },
      { ...report, symptoms: [{ id: 'a'.repeat(65), state: 'present' }] },
      { ...report, symptoms: [{ id: 'checkout-5xx', state: 'on fire' }] },
      {
        ...report,
        symptoms: Array.from({ length: 65 }, (_, index) => ({
          id: `symptom-${index}`,
          state: 'present',
        })),
      },
      { symptoms: report.symptoms },
    ]
    refused.forEach((payload) => {
      expect(RunnerReportRequestSchema.safeParse(payload).success).toBe(false)
    })
  })
})

describe('wire contract me schemas', () => {
  it('parses learner, grade, and /me response', () => {
    const learner = { id: 'learner-1', displayName: 'Ada', seed: 123 }
    const grade = { exerciseId: 'outage-1-1', outcome: 'passed' }

    expect(LearnerSchema.safeParse(learner).success).toBe(true)
    expect(GradeSchema.safeParse(grade).success).toBe(true)
    expect(MeResponseSchema.safeParse({ learner, grades: [grade] }).success).toBe(true)
    expect(
      MeResponseSchema.safeParse({ learner: { ...learner, displayName: '' }, grades: [] }).success
    ).toBe(false)
    expect(GradeSchema.safeParse({ exerciseId: 'outage-1-1', outcome: 'skipped' }).success).toBe(
      false
    )
  })
})

describe('wire contract error schemas', () => {
  it('parses every wire error and api error variant', () => {
    const wireErrors = [
      { code: 'unauthorized', message: 'sign in required' },
      { code: 'forbidden', message: 'module is locked' },
      { code: 'not_found', message: 'attempt not found' },
      { code: 'bad_request', message: 'invalid body' },
      { code: 'conflict', message: 'attempt already running' },
      { code: 'restart_limit_reached', message: 'no restarts left', restartLimit: 2 },
      { code: 'server_error', message: 'unexpected error' },
    ]

    wireErrors.forEach((payload) => {
      expect(WireErrorSchema.safeParse(payload).success).toBe(true)
      expect(ApiErrorSchema.safeParse(payload).success).toBe(true)
    })

    const clientErrors = [
      { code: 'network', message: 'offline' },
      { code: 'invalid_response', status: 502, message: 'bad gateway' },
    ]

    clientErrors.forEach((payload) => {
      expect(WireErrorSchema.safeParse(payload).success).toBe(false)
      expect(ApiErrorSchema.safeParse(payload).success).toBe(true)
    })

    expect(
      WireErrorSchema.safeParse({ code: 'restart_limit_reached', message: 'limit' }).success
    ).toBe(false)
    expect(ApiErrorSchema.safeParse({ code: 'teapot', message: 'nope' }).success).toBe(false)
  })
})
