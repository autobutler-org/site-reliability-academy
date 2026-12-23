import {
  IngestAlertmanagerRequestSchema,
  PostRoomMessageRequestSchema,
  RunnerReportRequestSchema,
  SilenceAlertRequestSchema,
  StartAttemptRequestSchema,
  SubmitAttemptRequestSchema,
  type AlertId,
  type ApiError,
  type AttemptId,
  type ExerciseId,
  type IngestAlertmanagerRequest,
  type Outcome,
  type RunnerReportRequest,
} from '@sra/domain/contract'
import { parseAlertId, parseAttemptId, parseExerciseId, parseLearnerId } from '@sra/domain/ids'
import { parseWith } from '@sra/domain/parse'
import { seedFromKey } from '@sra/domain/random'
import { isErr, isOk } from '@sra/domain/result'
import { describe, expect, it } from 'vitest'

import type { ApiClient } from './client'
import { createHttpApiClient, type FetchLike } from './http'
import { createMemoryApiClient, type MemoryApiClientOptions, type MemoryExercise } from './memory'

const mustExerciseId = (raw: string): ExerciseId => {
  const parsed = parseExerciseId(raw)
  if (parsed.kind === 'err') throw new Error(`Bad exercise id: ${raw}`)
  return parsed.value
}

const mustAttemptId = (raw: string): AttemptId => {
  const parsed = parseAttemptId(raw)
  if (parsed.kind === 'err') throw new Error(`Bad attempt id: ${raw}`)
  return parsed.value
}

const mustAlertId = (raw: string): AlertId => {
  const parsed = parseAlertId(raw)
  if (parsed.kind === 'err') throw new Error(`Bad alert id: ${raw}`)
  return parsed.value
}

const mustLearnerId = (raw: string) => {
  const parsed = parseLearnerId(raw)
  if (parsed.kind === 'err') throw new Error(`Bad learner id: ${raw}`)
  return parsed.value
}

const statusForError = (error: ApiError): number => {
  switch (error.code) {
    case 'unauthorized':
      return 401
    case 'forbidden':
      return 403
    case 'not_found':
      return 404
    case 'bad_request':
      return 400
    case 'conflict':
    case 'restart_limit_reached':
      return 409
    case 'server_error':
    case 'network':
    case 'invalid_response':
      return 500
  }
}

const jsonResponse = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const parseBody = (init?: RequestInit): unknown => {
  if (typeof init?.body !== 'string') return undefined
  return JSON.parse(init.body)
}

const bearerToken = (init?: RequestInit): string =>
  (new Headers(init?.headers).get('Authorization') ?? '').replace(/^Bearer /, '')

const createStubServerFetch = (backing: ApiClient): FetchLike => {
  return async (input, init) => {
    const method = init?.method ?? 'GET'
    const url = new URL(input)
    const path = url.pathname
    const reply = <T>(
      result:
        | { readonly kind: 'ok'; readonly value: T }
        | { readonly kind: 'err'; readonly error: ApiError }
    ): Response =>
      result.kind === 'ok'
        ? jsonResponse(result.value, 200)
        : jsonResponse(result.error, statusForError(result.error))
    const badRequest = (message: string): Response =>
      jsonResponse({ code: 'bad_request', message }, 400)

    if (method === 'POST' && path === '/runner/report') {
      const report = parseWith(RunnerReportRequestSchema)(parseBody(init))
      return report.kind === 'err'
        ? badRequest('Invalid runner report')
        : reply(await backing.reportRunner(bearerToken(init), report.value))
    }

    if (method === 'POST' && path === '/ingest/alertmanager') {
      const webhook = parseWith(IngestAlertmanagerRequestSchema)(parseBody(init))
      return webhook.kind === 'err'
        ? badRequest('Invalid Alertmanager webhook')
        : reply(await backing.ingestAlertmanager(bearerToken(init), webhook.value))
    }

    const attemptMatch =
      /^\/attempts\/([^/]+)\/(alerts|room|runner-token)(?:\/([^/]+)\/(ack|silence))?$/.exec(path)
    if (attemptMatch?.[1] !== undefined) {
      const attempt = parseAttemptId(decodeURIComponent(attemptMatch[1]))
      if (attempt.kind === 'err') return badRequest('Invalid attempt id')
      const [, , resource, rawAlertId, action] = attemptMatch

      if (method === 'GET' && resource === 'alerts' && rawAlertId === undefined) {
        return reply(await backing.listAlerts(attempt.value))
      }
      if (method === 'POST' && resource === 'runner-token') {
        return reply(await backing.issueRunnerToken(attempt.value))
      }
      if (method === 'POST' && resource === 'room') {
        const post = parseWith(PostRoomMessageRequestSchema)(parseBody(init))
        return post.kind === 'err'
          ? badRequest('Invalid room message')
          : reply(await backing.postRoomMessage(attempt.value, post.value))
      }
      if (method === 'POST' && rawAlertId !== undefined) {
        const alert = parseAlertId(decodeURIComponent(rawAlertId))
        if (alert.kind === 'err') return badRequest('Invalid alert id')
        if (action === 'ack') {
          return reply(await backing.acknowledgeAlert(attempt.value, alert.value))
        }
        const silence = parseWith(SilenceAlertRequestSchema)(parseBody(init))
        return silence.kind === 'err'
          ? badRequest('Invalid silence request')
          : reply(await backing.silenceAlert(attempt.value, alert.value, silence.value))
      }
    }

    if (method === 'GET' && path === '/me') {
      const result = await backing.getMe()
      return result.kind === 'ok'
        ? jsonResponse(result.value, 200)
        : jsonResponse(result.error, statusForError(result.error))
    }

    const startMatch = /^\/exercises\/([^/]+)\/attempts$/.exec(path)
    if (method === 'POST' && startMatch?.[1] !== undefined) {
      const idResult = parseExerciseId(decodeURIComponent(startMatch[1]))
      if (idResult.kind === 'err') {
        return jsonResponse({ code: 'bad_request', message: 'Invalid exercise id' }, 400)
      }
      const reqResult = parseWith(StartAttemptRequestSchema)(parseBody(init))
      if (reqResult.kind === 'err') {
        return jsonResponse({ code: 'bad_request', message: 'Invalid start request' }, 400)
      }
      const result = await backing.startAttempt(idResult.value, reqResult.value)
      return result.kind === 'ok'
        ? jsonResponse(result.value, 201)
        : jsonResponse(result.error, statusForError(result.error))
    }

    const submitMatch = /^\/attempts\/([^/]+)\/submit$/.exec(path)
    if (method === 'POST' && submitMatch?.[1] !== undefined) {
      const idResult = parseAttemptId(decodeURIComponent(submitMatch[1]))
      if (idResult.kind === 'err') {
        return jsonResponse({ code: 'bad_request', message: 'Invalid attempt id' }, 400)
      }
      const reqResult = parseWith(SubmitAttemptRequestSchema)(parseBody(init))
      if (reqResult.kind === 'err') {
        return jsonResponse({ code: 'bad_request', message: 'Invalid submit request' }, 400)
      }
      const result = await backing.submitAttempt(idResult.value, reqResult.value)
      return result.kind === 'ok'
        ? jsonResponse(result.value, 200)
        : jsonResponse(result.error, statusForError(result.error))
    }

    const getAttemptMatch = /^\/attempts\/([^/]+)$/.exec(path)
    if (method === 'GET' && getAttemptMatch?.[1] !== undefined) {
      const idResult = parseAttemptId(decodeURIComponent(getAttemptMatch[1]))
      if (idResult.kind === 'err') {
        return jsonResponse({ code: 'bad_request', message: 'Invalid attempt id' }, 400)
      }
      const result = await backing.getAttempt(idResult.value)
      return result.kind === 'ok'
        ? jsonResponse(result.value, 200)
        : jsonResponse(result.error, statusForError(result.error))
    }

    return jsonResponse({ code: 'not_found', message: `No route for ${method} ${path}` }, 404)
  }
}

const practiceId = mustExerciseId('practice-1')
const outageId = mustExerciseId('outage-1-1')
const singleVariantOutageId = mustExerciseId('outage-single')
const actFinalId = mustExerciseId('final-1')
const unknownExerciseId = mustExerciseId('does-not-exist')
const unknownAttemptId = mustAttemptId('attempt-999')

const errorRateAlertId = mustAlertId('alert-error-rate')
const flappingAlertId = mustAlertId('alert-disk/flapping')
const unknownAlertId = mustAlertId('alert-999')

const testExercises: readonly MemoryExercise[] = [
  {
    id: practiceId,
    policy: { pressure: 'practice' },
    variants: ['variant-a', 'variant-b'],
  },
  {
    id: outageId,
    policy: { pressure: 'module_final' },
    variants: ['variant-a', 'variant-b', 'variant-c'],
    scriptedAlerts: [
      {
        id: errorRateAlertId,
        name: 'HighErrorRate',
        labels: { alertname: 'HighErrorRate', service: 'checkout' },
        annotations: { summary: 'Checkout is failing', description: '5% of requests fail' },
        severity: 'critical',
      },
      {
        id: flappingAlertId,
        name: 'DiskFilling',
        labels: { alertname: 'DiskFilling' },
        annotations: { summary: 'Disk is filling', description: '' },
        severity: 'info',
      },
    ],
  },
  {
    id: singleVariantOutageId,
    policy: { pressure: 'module_final' },
    variants: ['only-variant'],
  },
  {
    id: actFinalId,
    policy: { pressure: 'act_final', restartLimit: 2 },
    variants: ['variant-a', 'variant-b', 'variant-c'],
  },
]

const defaultTestOptions = (overrides: MemoryApiClientOptions = {}): MemoryApiClientOptions => ({
  learner: {
    id: mustLearnerId('learner-ada'),
    displayName: 'Ada Lovelace',
    seed: seedFromKey('learner-ada'),
  },
  exercises: testExercises,
  ...overrides,
})

const implementations: readonly {
  readonly name: string
  readonly create: (options?: MemoryApiClientOptions) => ApiClient
}[] = [
  {
    name: 'in-memory client',
    create: (options) => createMemoryApiClient(defaultTestOptions(options)),
  },
  {
    name: 'HTTP client over stub server',
    create: (options) =>
      createHttpApiClient({
        baseUrl: 'https://graupel-api.test',
        fetch: createStubServerFetch(createMemoryApiClient(defaultTestOptions(options))),
      }),
  },
]

describe.each(implementations)('ApiClient contract ($name)', ({ create }) => {
  it('returns the learner profile and initial grades from GET /me', async () => {
    const client = create()
    const me = await client.getMe()

    expect(isOk(me)).toBe(true)
    if (me.kind !== 'ok') return
    expect(me.value.learner).toEqual({
      id: mustLearnerId('learner-ada'),
      displayName: 'Ada Lovelace',
      seed: seedFromKey('learner-ada'),
    })
    expect(me.value.grades).toEqual([])
  })

  it('starts an attempt, fetches it by id, submits it, and records the grade on /me', async () => {
    const client = create()

    const started = await client.startAttempt(practiceId)
    expect(isOk(started)).toBe(true)
    if (started.kind !== 'ok') return
    expect(started.value.state.status).toBe('running')
    expect(started.value.state.exerciseId).toBe(practiceId)
    expect(started.value.state.restarts).toBe(0)

    const fetched = await client.getAttempt(started.value.id)
    expect(fetched).toEqual(started)

    const submitted = await client.submitAttempt(started.value.id, { note: 'restarted pod' })
    expect(isOk(submitted)).toBe(true)
    if (submitted.kind !== 'ok') return
    expect(submitted.value.id).toBe(started.value.id)
    expect(submitted.value.state.status).toBe('graded')
    if (submitted.value.state.status !== 'graded') return
    expect(submitted.value.state.outcome).toBe('passed')
    expect(submitted.value.state.messages).toHaveLength(1)
    expect(submitted.value.state.messages[0]?.body).toBe('restarted pod')

    const fetchedAfter = await client.getAttempt(started.value.id)
    expect(fetchedAfter).toEqual(submitted)

    const me = await client.getMe()
    expect(isOk(me)).toBe(true)
    if (me.kind !== 'ok') return
    expect(me.value.grades).toEqual([{ exerciseId: practiceId, outcome: 'passed' }])
  })

  it('rejects starting when already running and rejects restarting when nothing is running', async () => {
    const client = create()

    const restartEarly = await client.startAttempt(practiceId, { mode: 'restart' })
    expect(isErr(restartEarly)).toBe(true)
    if (restartEarly.kind === 'err') expect(restartEarly.error.code).toBe('conflict')

    const first = await client.startAttempt(practiceId, { mode: 'start' })
    expect(isOk(first)).toBe(true)

    const duplicateStart = await client.startAttempt(practiceId, { mode: 'start' })
    expect(isErr(duplicateStart)).toBe(true)
    if (duplicateStart.kind === 'err') expect(duplicateStart.error.code).toBe('conflict')
  })

  it('restarts practice attempts without incrementing restarts and marks the previous attempt abandoned', async () => {
    const client = create()

    const first = await client.startAttempt(practiceId)
    expect(isOk(first)).toBe(true)
    if (first.kind !== 'ok') return

    const second = await client.startAttempt(practiceId, { mode: 'restart' })
    expect(isOk(second)).toBe(true)
    if (second.kind !== 'ok') return
    expect(second.value.id).not.toBe(first.value.id)
    expect(second.value.state.status).toBe('running')
    expect(second.value.state.restarts).toBe(0)

    const oldAttempt = await client.getAttempt(first.value.id)
    expect(isOk(oldAttempt)).toBe(true)
    if (oldAttempt.kind !== 'ok') return
    expect(oldAttempt.value.state.status).toBe('abandoned')
  })

  it('restarts module finals on a new variant and refuses when no other variant exists', async () => {
    const client = create()

    const first = await client.startAttempt(outageId)
    expect(isOk(first)).toBe(true)
    if (first.kind !== 'ok') return

    const second = await client.startAttempt(outageId, { mode: 'restart' })
    expect(isOk(second)).toBe(true)
    if (second.kind !== 'ok') return
    expect(second.value.state.variant).not.toBe(first.value.state.variant)
    expect(second.value.state.restarts).toBe(1)

    const singleFirst = await client.startAttempt(singleVariantOutageId)
    expect(isOk(singleFirst)).toBe(true)
    const singleRestart = await client.startAttempt(singleVariantOutageId, { mode: 'restart' })
    expect(isErr(singleRestart)).toBe(true)
    if (singleRestart.kind === 'err') expect(singleRestart.error.code).toBe('conflict')
  })

  it('enforces restartLimit on act finals', async () => {
    const client = create()

    const first = await client.startAttempt(actFinalId)
    expect(isOk(first)).toBe(true)
    const second = await client.startAttempt(actFinalId, { mode: 'restart' })
    expect(isOk(second)).toBe(true)
    if (second.kind === 'ok') expect(second.value.state.restarts).toBe(1)

    const third = await client.startAttempt(actFinalId, { mode: 'restart' })
    expect(isOk(third)).toBe(true)
    if (third.kind === 'ok') expect(third.value.state.restarts).toBe(2)

    const fourth = await client.startAttempt(actFinalId, { mode: 'restart' })
    expect(isErr(fourth)).toBe(true)
    if (fourth.kind !== 'err') return
    expect(fourth.error.code).toBe('restart_limit_reached')
    if (fourth.error.code === 'restart_limit_reached') {
      expect(fourth.error.restartLimit).toBe(2)
    }
  })

  it('assigns a new variant when retrying a failed module final', async () => {
    const outcomes: Outcome[] = ['failed', 'passed']
    let index = 0
    const client = create({
      gradeAttempt: () => outcomes[index++] ?? 'passed',
    })

    const first = await client.startAttempt(outageId)
    expect(isOk(first)).toBe(true)
    if (first.kind !== 'ok') return

    const failed = await client.submitAttempt(first.value.id)
    expect(isOk(failed)).toBe(true)
    if (failed.kind === 'ok' && failed.value.state.status === 'graded') {
      expect(failed.value.state.outcome).toBe('failed')
    }

    const retry = await client.startAttempt(outageId)
    expect(isOk(retry)).toBe(true)
    if (retry.kind !== 'ok') return
    expect(retry.value.state.variant).not.toBe(first.value.state.variant)
  })

  it('rejects submitting a non-running attempt', async () => {
    const client = create()

    const started = await client.startAttempt(practiceId)
    expect(isOk(started)).toBe(true)
    if (started.kind !== 'ok') return

    const firstSubmit = await client.submitAttempt(started.value.id)
    expect(isOk(firstSubmit)).toBe(true)

    const secondSubmit = await client.submitAttempt(started.value.id)
    expect(isErr(secondSubmit)).toBe(true)
    if (secondSubmit.kind === 'err') expect(secondSubmit.error.code).toBe('conflict')

    const submitWithNoteAfterGraded = await client.submitAttempt(started.value.id, {
      note: 'late note',
    })
    expect(isErr(submitWithNoteAfterGraded)).toBe(true)
    if (submitWithNoteAfterGraded.kind === 'err') {
      expect(submitWithNoteAfterGraded.error.code).toBe('conflict')
    }
  })

  it('supports initial grades and an injected deterministic clock', async () => {
    let ticks = 500
    const client = create({
      grades: [{ exerciseId: outageId, outcome: 'passed' }],
      now: () => {
        ticks += 10
        return ticks
      },
    })

    const me = await client.getMe()
    expect(isOk(me)).toBe(true)
    if (me.kind === 'ok') {
      expect(me.value.grades).toEqual([{ exerciseId: outageId, outcome: 'passed' }])
    }

    const started = await client.startAttempt(practiceId)
    expect(isOk(started)).toBe(true)
    if (started.kind === 'ok' && started.value.state.status === 'running') {
      expect(started.value.state.startedAt).toBe(510)
    }
  })

  it('returns not_found for unknown exercise and attempt ids', async () => {
    const client = create()

    const badStart = await client.startAttempt(unknownExerciseId)
    expect(isErr(badStart)).toBe(true)
    if (badStart.kind === 'err') expect(badStart.error.code).toBe('not_found')

    const badGet = await client.getAttempt(unknownAttemptId)
    expect(isErr(badGet)).toBe(true)
    if (badGet.kind === 'err') expect(badGet.error.code).toBe('not_found')

    const badSubmit = await client.submitAttempt(unknownAttemptId)
    expect(isErr(badSubmit)).toBe(true)
    if (badSubmit.kind === 'err') expect(badSubmit.error.code).toBe('not_found')
  })
})

const FIXED_NOW = 5_000
const FIFTEEN_MINUTES = 15 * 60 * 1_000

const symptomReport = (state: 'present' | 'absent'): RunnerReportRequest => ({
  observedAt: 4_000,
  symptoms: [
    { id: 'checkout-5xx', state },
    { id: 'queue-backlog', state: 'absent' },
  ],
})

const webhook = (
  status: 'firing' | 'resolved',
  labels: Readonly<Record<string, string>>,
  fingerprint = 'c3a1b2d4e5f60718'
): IngestAlertmanagerRequest => ({
  version: '4',
  status,
  alerts: [
    {
      status,
      labels,
      annotations: { summary: 'Latency is high' },
      startsAt: '2026-12-23T09:52:26.739266876+02:00',
      endsAt: status === 'firing' ? '0001-01-01T00:00:00Z' : '2026-12-23T08:10:00Z',
      fingerprint: mustAlertId(fingerprint),
    },
  ],
})

describe.each(implementations)('ApiClient incident console contract ($name)', ({ create }) => {
  it('lists the alerts an exercise scripts, and nothing about which are noise', async () => {
    const client = create({ now: () => FIXED_NOW })
    const started = await client.startAttempt(outageId)
    if (started.kind !== 'ok') throw new Error('Expected the attempt to start')

    const listed = await client.listAlerts(started.value.id)
    expect(listed).toEqual({
      kind: 'ok',
      value: {
        alerts: [
          {
            id: errorRateAlertId,
            name: 'HighErrorRate',
            labels: { alertname: 'HighErrorRate', service: 'checkout' },
            annotations: { summary: 'Checkout is failing', description: '5% of requests fail' },
            severity: 'critical',
            status: 'firing',
            source: 'scripted',
            firedAt: FIXED_NOW,
          },
          {
            id: flappingAlertId,
            name: 'DiskFilling',
            labels: { alertname: 'DiskFilling' },
            annotations: { summary: 'Disk is filling', description: '' },
            severity: 'info',
            status: 'firing',
            source: 'scripted',
            firedAt: FIXED_NOW,
          },
        ],
      },
    })
    expect(started.value.state.status === 'running' && started.value.state.alerts).toEqual(
      listed.kind === 'ok' && listed.value.alerts
    )

    const quiet = await client.startAttempt(practiceId)
    if (quiet.kind !== 'ok') throw new Error('Expected the attempt to start')
    expect(await client.listAlerts(quiet.value.id)).toEqual({ kind: 'ok', value: { alerts: [] } })
  })

  it('fires the scripted alerts again on a restart', async () => {
    const client = create()
    await client.startAttempt(outageId)
    const restarted = await client.startAttempt(outageId, { mode: 'restart' })
    if (restarted.kind !== 'ok') throw new Error('Expected the attempt to restart')

    const listed = await client.listAlerts(restarted.value.id)
    expect(listed.kind === 'ok' && listed.value.alerts.map((alert) => alert.status)).toEqual([
      'firing',
      'firing',
    ])
  })

  it('acknowledges a firing alert once, then silences it for a duration', async () => {
    const client = create({ now: () => FIXED_NOW })
    const started = await client.startAttempt(outageId)
    if (started.kind !== 'ok') throw new Error('Expected the attempt to start')
    const attemptId = started.value.id

    const acknowledged = await client.acknowledgeAlert(attemptId, errorRateAlertId)
    expect(acknowledged.kind === 'ok' && acknowledged.value).toMatchObject({
      id: errorRateAlertId,
      status: 'acknowledged',
      acknowledgedAt: FIXED_NOW,
    })

    const again = await client.acknowledgeAlert(attemptId, errorRateAlertId)
    expect(again.kind === 'err' && again.error.code).toBe('conflict')

    const silenced = await client.silenceAlert(attemptId, errorRateAlertId, {
      durationMs: 600_000,
      reason: 'Known issue, rollback in progress',
    })
    expect(silenced.kind === 'ok' && silenced.value).toMatchObject({
      id: errorRateAlertId,
      status: 'silenced',
      silencedUntil: FIXED_NOW + 600_000,
      acknowledgedAt: FIXED_NOW,
    })

    const flapping = await client.silenceAlert(attemptId, flappingAlertId, {
      durationMs: 60_000,
      reason: 'Flapping',
    })
    expect(flapping.kind === 'ok' && flapping.value).toMatchObject({
      id: flappingAlertId,
      status: 'silenced',
      silencedUntil: FIXED_NOW + 60_000,
    })

    const listed = await client.listAlerts(attemptId)
    expect(listed.kind === 'ok' && listed.value.alerts.map((alert) => alert.status)).toEqual([
      'silenced',
      'silenced',
    ])
    const fetched = await client.getAttempt(attemptId)
    expect(fetched.kind === 'ok' && fetched.value.state.status === 'running').toBe(true)
  })

  it('refuses alert actions on unknown ids, bad silences and finished attempts', async () => {
    const client = create()
    const started = await client.startAttempt(outageId)
    if (started.kind !== 'ok') throw new Error('Expected the attempt to start')
    const attemptId = started.value.id
    const silence = { durationMs: 60_000, reason: 'Flapping' }

    const codes = async (
      calls: readonly Promise<{ readonly kind: string; readonly error?: ApiError }>[]
    ): Promise<readonly (string | undefined)[]> =>
      (await Promise.all(calls)).map((result) => result.error?.code)

    expect(
      await codes([
        client.listAlerts(unknownAttemptId),
        client.acknowledgeAlert(unknownAttemptId, errorRateAlertId),
        client.silenceAlert(unknownAttemptId, errorRateAlertId, silence),
        client.acknowledgeAlert(attemptId, unknownAlertId),
        client.silenceAlert(attemptId, unknownAlertId, silence),
      ])
    ).toEqual(['not_found', 'not_found', 'not_found', 'not_found', 'not_found'])

    expect(
      await codes([
        client.silenceAlert(attemptId, errorRateAlertId, { durationMs: 0, reason: 'Flapping' }),
        client.silenceAlert(attemptId, errorRateAlertId, { durationMs: 60_000, reason: '  ' }),
      ])
    ).toEqual(['bad_request', 'bad_request'])

    await client.submitAttempt(attemptId)
    expect(
      await codes([
        client.acknowledgeAlert(attemptId, errorRateAlertId),
        client.silenceAlert(attemptId, errorRateAlertId, silence),
      ])
    ).toEqual(['conflict', 'conflict'])
    const listed = await client.listAlerts(attemptId)
    expect(listed.kind === 'ok' && listed.value.alerts).toHaveLength(2)
  })

  it('posts learner messages to the incident room, with a status page update when given one', async () => {
    const client = create({ now: () => FIXED_NOW })
    const started = await client.startAttempt(practiceId)
    if (started.kind !== 'ok') throw new Error('Expected the attempt to start')
    const attemptId = started.value.id

    const first = await client.postRoomMessage(attemptId, { body: '  Looking at the ingress. ' })
    expect(first).toEqual({
      kind: 'ok',
      value: {
        id: 'message-1',
        at: FIXED_NOW,
        sender: { kind: 'learner' },
        body: 'Looking at the ingress.',
      },
    })

    const second = await client.postRoomMessage(attemptId, {
      body: 'Checkout is failing for some customers.',
      statusUpdate: { status: 'investigating' },
    })
    expect(second).toEqual({
      kind: 'ok',
      value: {
        id: 'message-2',
        at: FIXED_NOW,
        sender: { kind: 'learner' },
        body: 'Checkout is failing for some customers.',
        statusUpdate: { status: 'investigating' },
      },
    })

    const submitted = await client.submitAttempt(attemptId, { note: 'rolled back' })
    if (submitted.kind !== 'ok' || submitted.value.state.status !== 'graded') {
      throw new Error('Expected the attempt to be graded')
    }
    expect(submitted.value.state.messages).toEqual([
      first.kind === 'ok' && first.value,
      second.kind === 'ok' && second.value,
      { id: 'message-3', at: FIXED_NOW, sender: { kind: 'learner' }, body: 'rolled back' },
    ])
  })

  it('refuses a blank room message, an unknown attempt and a finished one', async () => {
    const client = create()
    const started = await client.startAttempt(practiceId)
    if (started.kind !== 'ok') throw new Error('Expected the attempt to start')

    const blank = await client.postRoomMessage(started.value.id, { body: '   ' })
    expect(blank.kind === 'err' && blank.error.code).toBe('bad_request')

    const missing = await client.postRoomMessage(unknownAttemptId, { body: 'hello' })
    expect(missing.kind === 'err' && missing.error.code).toBe('not_found')

    await client.submitAttempt(started.value.id)
    const late = await client.postRoomMessage(started.value.id, { body: 'one more thing' })
    expect(late.kind === 'err' && late.error.code).toBe('conflict')
  })

  it('issues a runner token for one running attempt that expires', async () => {
    let now = FIXED_NOW
    const client = create({ now: () => now })
    const started = await client.startAttempt(practiceId)
    if (started.kind !== 'ok') throw new Error('Expected the attempt to start')

    const issued = await client.issueRunnerToken(started.value.id)
    expect(issued).toEqual({
      kind: 'ok',
      value: {
        token: 'runner-token-1',
        attemptId: started.value.id,
        expiresAt: FIXED_NOW + FIFTEEN_MINUTES,
      },
    })
    const next = await client.issueRunnerToken(started.value.id)
    expect(next.kind === 'ok' && next.value.token).toBe('runner-token-2')

    const missing = await client.issueRunnerToken(unknownAttemptId)
    expect(missing.kind === 'err' && missing.error.code).toBe('not_found')

    now = FIXED_NOW + FIFTEEN_MINUTES - 1
    const inTime = await client.reportRunner('runner-token-1', symptomReport('present'))
    expect(inTime).toEqual({ kind: 'ok', value: { accepted: 2 } })

    now = FIXED_NOW + FIFTEEN_MINUTES
    const expiredReport = await client.reportRunner('runner-token-1', symptomReport('present'))
    expect(expiredReport.kind === 'err' && expiredReport.error.code).toBe('unauthorized')
    const expiredIngest = await client.ingestAlertmanager(
      'runner-token-1',
      webhook('firing', { alertname: 'HighLatency' })
    )
    expect(expiredIngest.kind === 'err' && expiredIngest.error.code).toBe('unauthorized')

    await client.submitAttempt(started.value.id)
    const finished = await client.issueRunnerToken(started.value.id)
    expect(finished.kind === 'err' && finished.error.code).toBe('conflict')
  })

  it('takes a symptom report from the runner and grades with the latest one', async () => {
    const client = create({
      gradeAttempt: (_attempt, _request, report) =>
        report?.symptoms.every((symptom) => symptom.state === 'absent') === true
          ? 'passed'
          : 'failed',
    })

    const unreported = await client.startAttempt(practiceId)
    if (unreported.kind !== 'ok') throw new Error('Expected the attempt to start')
    const failed = await client.submitAttempt(unreported.value.id)
    expect(failed.kind === 'ok' && failed.value.state.status === 'graded').toBe(true)
    if (failed.kind === 'ok' && failed.value.state.status === 'graded') {
      expect(failed.value.state.outcome).toBe('failed')
    }

    const started = await client.startAttempt(practiceId)
    if (started.kind !== 'ok') throw new Error('Expected the attempt to start')
    const issued = await client.issueRunnerToken(started.value.id)
    if (issued.kind !== 'ok') throw new Error('Expected a runner token')
    const { token } = issued.value

    expect(await client.reportRunner(token, symptomReport('present'))).toEqual({
      kind: 'ok',
      value: { accepted: 2 },
    })
    expect(await client.reportRunner(token, symptomReport('absent'))).toEqual({
      kind: 'ok',
      value: { accepted: 2 },
    })

    const forged = await client.reportRunner('not-a-token', symptomReport('absent'))
    expect(forged.kind === 'err' && forged.error.code).toBe('unauthorized')

    const freeText = await client.reportRunner(token, {
      observedAt: 4_000,
      symptoms: [{ id: 'kubectl get secrets -A', state: 'present' }],
    })
    expect(freeText.kind === 'err' && freeText.error.code).toBe('bad_request')

    const submitted = await client.submitAttempt(started.value.id)
    if (submitted.kind !== 'ok' || submitted.value.state.status !== 'graded') {
      throw new Error('Expected the attempt to be graded')
    }
    expect(submitted.value.state.outcome).toBe('passed')

    const late = await client.reportRunner(token, symptomReport('absent'))
    expect(late.kind === 'err' && late.error.code).toBe('conflict')
  })

  it('turns an Alertmanager webhook into alerts on the attempt the token names', async () => {
    const client = create()
    const started = await client.startAttempt(practiceId)
    if (started.kind !== 'ok') throw new Error('Expected the attempt to start')
    const issued = await client.issueRunnerToken(started.value.id)
    if (issued.kind !== 'ok') throw new Error('Expected a runner token')
    const { token } = issued.value
    const firing = webhook('firing', { alertname: 'HighLatency', severity: 'critical' })

    expect(await client.ingestAlertmanager(token, firing)).toEqual({
      kind: 'ok',
      value: { accepted: 1 },
    })
    expect(await client.ingestAlertmanager(token, firing)).toEqual({
      kind: 'ok',
      value: { accepted: 1 },
    })
    await client.ingestAlertmanager(token, webhook('firing', { severity: 'page' }, 'aa11bb22'))

    const listed = await client.listAlerts(started.value.id)
    expect(listed).toEqual({
      kind: 'ok',
      value: {
        alerts: [
          {
            id: 'c3a1b2d4e5f60718',
            name: 'HighLatency',
            labels: { alertname: 'HighLatency', severity: 'critical' },
            annotations: { summary: 'Latency is high', description: '' },
            severity: 'critical',
            status: 'firing',
            source: 'alertmanager',
            firedAt: Date.parse('2026-12-23T07:52:26.739Z'),
          },
          {
            id: 'aa11bb22',
            name: 'aa11bb22',
            labels: { severity: 'page' },
            annotations: { summary: 'Latency is high', description: '' },
            severity: 'warning',
            status: 'firing',
            source: 'alertmanager',
            firedAt: Date.parse('2026-12-23T07:52:26.739Z'),
          },
        ],
      },
    })

    await client.acknowledgeAlert(started.value.id, mustAlertId('c3a1b2d4e5f60718'))
    await client.ingestAlertmanager(token, webhook('resolved', { alertname: 'HighLatency' }))
    await client.ingestAlertmanager(
      token,
      webhook('resolved', { alertname: 'NeverSeenFiring' }, 'ff00ff00')
    )
    const afterResolve = await client.listAlerts(started.value.id)
    expect(
      afterResolve.kind === 'ok' &&
        afterResolve.value.alerts.map(({ id, status }) => ({ id, status }))
    ).toEqual([
      { id: 'c3a1b2d4e5f60718', status: 'resolved' },
      { id: 'aa11bb22', status: 'firing' },
      { id: 'ff00ff00', status: 'resolved' },
    ])
    expect(afterResolve.kind === 'ok' && afterResolve.value.alerts[0]).toMatchObject({
      resolvedAt: Date.parse('2026-12-23T08:10:00Z'),
      acknowledgedAt: expect.any(Number),
    })
  })

  it('refuses a webhook with a bad token, a bad body or a finished attempt', async () => {
    const client = create()
    const started = await client.startAttempt(practiceId)
    if (started.kind !== 'ok') throw new Error('Expected the attempt to start')
    const issued = await client.issueRunnerToken(started.value.id)
    if (issued.kind !== 'ok') throw new Error('Expected a runner token')
    const firing = webhook('firing', { alertname: 'HighLatency' })
    const [alert] = firing.alerts
    if (alert === undefined) throw new Error('Expected a webhook alert')

    const forged = await client.ingestAlertmanager('', firing)
    expect(forged.kind === 'err' && forged.error.code).toBe('unauthorized')

    const malformed = await client.ingestAlertmanager(issued.value.token, {
      ...firing,
      alerts: [{ ...alert, startsAt: 'yesterday' }],
    })
    expect(malformed.kind === 'err' && malformed.error.code).toBe('bad_request')

    await client.submitAttempt(started.value.id)
    const late = await client.ingestAlertmanager(issued.value.token, firing)
    expect(late.kind === 'err' && late.error.code).toBe('conflict')
  })

  it('honors variantChoice on a practice restart and on the next practice start', async () => {
    const client = create()
    const first = await client.startAttempt(practiceId)
    if (first.kind !== 'ok') throw new Error('Expected the attempt to start')
    const { variant } = first.value.state

    const same = await client.startAttempt(practiceId, { mode: 'restart', variantChoice: 'same' })
    expect(same.kind === 'ok' && same.value.state.variant).toBe(variant)

    const changed = await client.startAttempt(practiceId, { mode: 'restart', variantChoice: 'new' })
    if (changed.kind !== 'ok') throw new Error('Expected the attempt to restart')
    expect(changed.value.state.variant).not.toBe(variant)
    expect(changed.value.state.restarts).toBe(0)

    await client.submitAttempt(changed.value.id)
    const repeat = await client.startAttempt(practiceId, { mode: 'start', variantChoice: 'same' })
    if (repeat.kind !== 'ok') throw new Error('Expected the attempt to start')
    expect(repeat.value.state.variant).toBe(changed.value.state.variant)

    await client.submitAttempt(repeat.value.id)
    const fresh = await client.startAttempt(practiceId, { mode: 'start', variantChoice: 'new' })
    expect(fresh.kind === 'ok' && fresh.value.state.variant).toBe(variant)
  })

  it('ignores variantChoice outside practice and grades a timed and an untimed attempt alike', async () => {
    const client = create()
    const first = await client.startAttempt(outageId, { mode: 'start', variantChoice: 'same' })
    if (first.kind !== 'ok') throw new Error('Expected the attempt to start')

    const restarted = await client.startAttempt(outageId, {
      mode: 'restart',
      variantChoice: 'same',
    })
    if (restarted.kind !== 'ok') throw new Error('Expected the attempt to restart')
    expect(restarted.value.state.variant).not.toBe(first.value.state.variant)
    expect(restarted.value.state.restarts).toBe(1)

    const timed = await client.startAttempt(practiceId, { mode: 'start', clockMode: 'timed' })
    if (timed.kind !== 'ok') throw new Error('Expected the attempt to start')
    const timedGrade = await client.submitAttempt(timed.value.id)

    const untimed = await client.startAttempt(practiceId, { mode: 'start', clockMode: 'untimed' })
    if (untimed.kind !== 'ok') throw new Error('Expected the attempt to start')
    expect(Object.keys(untimed.value.state)).toEqual(Object.keys(timed.value.state))
    const untimedGrade = await client.submitAttempt(untimed.value.id)

    ;[timedGrade, untimedGrade].forEach((grade) => {
      expect(grade.kind === 'ok' && grade.value.state.status === 'graded').toBe(true)
      if (grade.kind === 'ok' && grade.value.state.status === 'graded') {
        expect(grade.value.state.outcome).toBe('passed')
      }
    })
  })
})

describe('createMemoryApiClient defaults', () => {
  it('loads exercises from the course outline and runs deterministically with no options', async () => {
    const first = createMemoryApiClient()
    const second = createMemoryApiClient()

    const [meA, meB] = await Promise.all([first.getMe(), second.getMe()])
    expect(meA).toEqual(meB)

    const [startA, startB] = await Promise.all([
      first.startAttempt(mustExerciseId('outage-1-1')),
      second.startAttempt(mustExerciseId('outage-1-1')),
    ])
    expect(isOk(startA)).toBe(true)
    expect(startA).toEqual(startB)

    const actFinalStart = await first.startAttempt(mustExerciseId('final-1'))
    expect(isOk(actFinalStart)).toBe(true)
    if (actFinalStart.kind === 'ok') {
      expect(actFinalStart.value.state.policy).toEqual({ pressure: 'act_final', restartLimit: 2 })
    }
  })
})
