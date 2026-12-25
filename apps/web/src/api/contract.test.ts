import { loadOutline } from '@sra/content/outline'
import { notStarted } from '@sra/domain/attempt'
import {
  CheckoutSessionRequestSchema,
  DeleteAccountRequestSchema,
  EntitlementSchema,
  FavorRecordSchema,
  GradeRecordSchema,
  IngestAlertmanagerRequestSchema,
  LogoutRequestSchema,
  PostmortemSubmissionSchema,
  PostRoomMessageRequestSchema,
  PreventionStatusSchema,
  RematchSubmissionSchema,
  RunnerReportRequestSchema,
  SilenceAlertRequestSchema,
  StartAttemptRequestSchema,
  SubmitAttemptRequestSchema,
  SubmitLectureQuizRequestSchema,
  VideoManifestEntrySchema,
  type AlertId,
  type ApiError,
  type AttemptId,
  type ExerciseId,
  type IngestAlertmanagerRequest,
  type Outcome,
  type PostmortemSubmission,
  type RunnerReportRequest,
} from '@sra/domain/contract'
import {
  parseActId,
  parseAlertId,
  parseAttemptId,
  parseExerciseId,
  parseLearnerId,
  parseLectureId,
} from '@sra/domain/ids'
import { parseWith } from '@sra/domain/parse'
import { seedFromKey } from '@sra/domain/random'
import { isErr, isOk, type Result } from '@sra/domain/result'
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

const must = <T>(parsed: Result<T, unknown>): T => {
  if (parsed.kind === 'err') throw new Error(`Bad fixture: ${JSON.stringify(parsed.error)}`)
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

const SESSION_CLOCK = 1_700_000_000_000

const createStubServerFetch = (backing: ApiClient, sessions: ApiClient): FetchLike => {
  const endSessionAfter = async <T>(
    result: Promise<Result<T, ApiError>>
  ): Promise<Result<T, ApiError>> => {
    const ended = await result
    if (ended.kind === 'ok') await sessions.logout()
    return ended
  }

  return async (input, init) => {
    const method = init?.method ?? 'GET'
    const url = new URL(input)
    const path = url.pathname
    const headers = new Headers(init?.headers)
    if (
      method !== 'GET' &&
      !headers.has('Authorization') &&
      headers.get('X-CSRF-Token') !== 'csrf-token-local'
    ) {
      return jsonResponse({ code: 'forbidden', message: 'CSRF token missing or wrong' }, 403)
    }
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

    if (method === 'GET' && path === '/session') return reply(await sessions.getSession())
    if (method === 'GET' && path === '/me/grades') return reply(await backing.listGradeRecords())
    if (method === 'GET' && path === '/me/favors') return reply(await backing.listFavors())
    if (method === 'GET' && path === '/me/entitlements') {
      return reply(await backing.listEntitlements())
    }
    if (method === 'GET' && path === '/videos') return reply(await backing.getVideoManifest())
    if (method === 'POST' && path === '/billing/portal') {
      return reply(await backing.createBillingPortalSession())
    }
    if (method === 'POST' && path === '/billing/checkout') {
      const checkout = parseWith(CheckoutSessionRequestSchema)(parseBody(init))
      return checkout.kind === 'err'
        ? badRequest('Invalid checkout request')
        : reply(await backing.createCheckoutSession(checkout.value))
    }
    if (method === 'POST' && (path === '/auth/logout' || path === '/auth/logout-all')) {
      return parseWith(LogoutRequestSchema)(parseBody(init)).kind === 'err'
        ? badRequest('Invalid sign-out request')
        : reply(
            await endSessionAfter(path === '/auth/logout' ? backing.logout() : backing.logoutAll())
          )
    }
    if (method === 'DELETE' && path === '/me') {
      const deletion = parseWith(DeleteAccountRequestSchema)(parseBody(init))
      return deletion.kind === 'err'
        ? badRequest('Invalid account deletion')
        : reply(await endSessionAfter(backing.deleteAccount(deletion.value)))
    }

    const debriefMatch = /^\/attempts\/([^/]+)\/(postmortem|rematch)$/.exec(path)
    if (method === 'POST' && debriefMatch?.[1] !== undefined) {
      const attempt = must(parseAttemptId(decodeURIComponent(debriefMatch[1])))
      if (debriefMatch[2] === 'postmortem') {
        const postmortem = parseWith(PostmortemSubmissionSchema)(parseBody(init))
        return postmortem.kind === 'err'
          ? badRequest('Invalid postmortem')
          : reply(await backing.submitPostmortem(attempt, postmortem.value))
      }
      const rematch = parseWith(RematchSubmissionSchema)(parseBody(init))
      return rematch.kind === 'err'
        ? badRequest('Invalid rematch')
        : reply(await backing.submitRematch(attempt, rematch.value))
    }

    const preventionMatch = /^\/exercises\/([^/]+)\/prevention$/.exec(path)
    if (method === 'GET' && preventionMatch?.[1] !== undefined) {
      return reply(
        await backing.getPreventionStatus(
          must(parseExerciseId(decodeURIComponent(preventionMatch[1])))
        )
      )
    }

    const reviewMatch = /^\/acts\/([^/]+)\/review$/.exec(path)
    if (method === 'GET' && reviewMatch?.[1] !== undefined) {
      return reply(await backing.getActReview(must(parseActId(decodeURIComponent(reviewMatch[1])))))
    }

    const playbackMatch = /^\/lectures\/([^/]+)\/playback$/.exec(path)
    if (method === 'POST' && playbackMatch?.[1] !== undefined) {
      return reply(
        await backing.signPlayback(must(parseLectureId(decodeURIComponent(playbackMatch[1]))))
      )
    }

    const quizMatch = /^\/lectures\/([^/]+)\/quiz$/.exec(path)
    if (method === 'POST' && quizMatch?.[1] !== undefined) {
      const submission = parseWith(SubmitLectureQuizRequestSchema)(parseBody(init))
      return submission.kind === 'err'
        ? badRequest('Invalid lecture quiz submission')
        : reply(
            await backing.submitLectureQuiz(
              must(parseLectureId(decodeURIComponent(quizMatch[1]))),
              submission.value
            )
          )
    }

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

const actOneId = must(parseActId('act-1'))
const unknownActId = must(parseActId('act-99'))
const filmedLectureId = must(parseLectureId('lecture-filmed'))
const briefLectureId = must(parseLectureId('lecture-brief'))
const unknownLectureId = must(parseLectureId('lecture-999'))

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
    actId: actOneId,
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
    actId: actOneId,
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
        now: () => 0,
        fetch: createStubServerFetch(
          createMemoryApiClient(defaultTestOptions(options)),
          createMemoryApiClient(defaultTestOptions({ ...options, now: () => SESSION_CLOCK }))
        ),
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

const START_TIME = 1_700_000_000_000
const sampleSha = 'a1b2c3d4'.repeat(5)
const unauthorized = { kind: 'err', error: { code: 'unauthorized', message: 'Sign in required' } }

const finishedPostmortem: PostmortemSubmission = {
  summary: 'Checkout failed for coupon users for ten minutes.',
  impact: 'About 1,400 failed checkouts; a quarter of the monthly error budget.',
  timeline: [
    { at: START_TIME, description: 'The burn-rate alert fired' },
    { at: START_TIME + 300_000, description: 'Rolled billing back' },
  ],
  contributingFactors: ['The canary never used a coupon'],
  actionItems: [{ description: 'Add a coupon checkout to the canary' }],
  commitSha: sampleSha,
}

const finishOutage = async (client: ApiClient, exerciseId = outageId): Promise<AttemptId> => {
  const started = must(await client.startAttempt(exerciseId))
  must(await client.submitAttempt(started.id))
  return started.id
}

describe.each(implementations)('ApiClient session contract ($name)', ({ create }) => {
  it('returns the session with the GitHub identity, an unconnected fork and a CSRF token', async () => {
    const session = await create().getSession()

    expect(session).toEqual({
      kind: 'ok',
      value: {
        learner: {
          id: mustLearnerId('learner-ada'),
          displayName: 'Ada Lovelace',
          seed: seedFromKey('learner-ada'),
        },
        github: {
          id: 1,
          login: 'local-learner',
          avatarUrl: 'https://avatars.example.test/local-learner.png',
        },
        fork: { status: 'not_connected' },
        csrf: {
          token: 'csrf-token-local',
          headerName: 'X-CSRF-Token',
          expiresAt: START_TIME + 43_200_000,
        },
        expiresAt: START_TIME + 43_200_000,
      },
    })
  })

  it('returns the GitHub identity and the connected fork it is given', async () => {
    const github = { id: 583_231, login: 'ada', avatarUrl: 'https://avatars.example.test/ada.png' }
    const fork = { status: 'connected', repo: 'ada/sra-labs', lastSyncedAt: START_TIME } as const
    const session = await create({ github, fork }).getSession()

    expect(isOk(session)).toBe(true)
    if (session.kind !== 'ok') return
    expect(session.value.github).toEqual(github)
    expect(session.value.fork).toEqual(fork)
  })

  it.each(['logout', 'logoutAll'] as const)(
    'ends the session on %s, after which only the video manifest still answers',
    async (signOut) => {
      const client = create()
      const attemptId = must(await client.startAttempt(outageId)).id

      expect(await client[signOut]()).toEqual({ kind: 'ok', value: { sessionsEnded: 1 } })

      expect(await client.getSession()).toEqual(unauthorized)
      expect(await client.getMe()).toEqual(unauthorized)
      expect(await client.startAttempt(practiceId)).toEqual(unauthorized)
      expect(await client.getAttempt(attemptId)).toEqual(unauthorized)
      expect(await client.submitAttempt(attemptId)).toEqual(unauthorized)
      expect(await client.listAlerts(attemptId)).toEqual(unauthorized)
      expect(await client.listGradeRecords()).toEqual(unauthorized)
      expect(await client.listFavors()).toEqual(unauthorized)
      expect(await client.listEntitlements()).toEqual(unauthorized)
      expect(await client.createBillingPortalSession()).toEqual(unauthorized)
      expect(await client.signPlayback(filmedLectureId)).toEqual(unauthorized)
      expect(await client.logout()).toEqual(unauthorized)
      expect(await client.logoutAll()).toEqual(unauthorized)
      expect(isOk(await client.getVideoManifest())).toBe(true)
    }
  )

  it('deletes the account only when the login is confirmed, and takes its data with it', async () => {
    const client = create({ grades: [{ exerciseId: practiceId, outcome: 'passed' }] })
    const attemptId = must(await client.startAttempt(outageId)).id
    const runner = must(await client.issueRunnerToken(attemptId))

    const wrongLogin = await client.deleteAccount({ confirmLogin: 'someone-else' })
    expect(isErr(wrongLogin)).toBe(true)
    if (wrongLogin.kind === 'err') expect(wrongLogin.error.code).toBe('bad_request')
    const blank = await client.deleteAccount({ confirmLogin: '' })
    expect(isErr(blank)).toBe(true)
    if (blank.kind === 'err') expect(blank.error.code).toBe('bad_request')
    expect(isOk(await client.getMe())).toBe(true)

    const deleted = await client.deleteAccount({ confirmLogin: 'local-learner' })
    expect(isOk(deleted)).toBe(true)
    if (deleted.kind === 'ok') expect(deleted.value.deletedAt).toBeGreaterThan(START_TIME)

    expect(await client.getMe()).toEqual(unauthorized)
    expect(await client.deleteAccount({ confirmLogin: 'local-learner' })).toEqual(unauthorized)
    const report = await client.reportRunner(runner.token, { observedAt: 1, symptoms: [] })
    expect(isErr(report)).toBe(true)
    if (report.kind === 'err') expect(report.error.code).toBe('unauthorized')
  })
})

describe.each(implementations)('ApiClient grading contract ($name)', ({ create }) => {
  it('records a commit-linked grade for a practice exercise, with no error budget score', async () => {
    const client = create()
    const started = must(await client.startAttempt(practiceId))
    must(await client.submitAttempt(started.id, { note: '', commitSha: sampleSha }))

    expect(await client.listGradeRecords()).toEqual({
      kind: 'ok',
      value: {
        grades: [
          {
            component: 'exercise',
            exerciseId: practiceId,
            outcome: 'passed',
            commitSha: sampleSha,
            gradedBy: 'api',
            gradedAt: START_TIME + 2_000,
          },
        ],
      },
    })
  })

  it('scores an outage from when the first alert was acknowledged and when it was submitted', async () => {
    const client = create({ gradeAttempt: () => 'failed' })
    const started = must(await client.startAttempt(outageId))
    must(await client.acknowledgeAlert(started.id, errorRateAlertId))
    must(await client.submitAttempt(started.id))

    const records = must(await client.listGradeRecords())
    expect(records.grades).toHaveLength(1)
    const [record] = records.grades
    expect(record).toMatchObject({
      component: 'outage',
      exerciseId: outageId,
      outcome: 'failed',
      gradedBy: 'api',
      gradedAt: START_TIME + 3_000,
    })
    expect(record?.commitSha).toBeUndefined()
    expect(record?.errorBudget).toMatchObject({
      sloTarget: 0.999,
      timeToDetectMs: 1_000,
      timeToMitigateMs: 2_000,
    })
    expect(record?.errorBudget?.budgetSpentPercent).toBeCloseTo(0.0827, 3)
    expect(record?.errorBudget?.budgetRemainingMs).toBeCloseTo(2_417_200, 0)
  })

  it('counts an outage nobody acknowledged as detected only when it was submitted', async () => {
    const client = create()
    await finishOutage(client)

    const [record] = must(await client.listGradeRecords()).grades
    expect(record?.errorBudget).toMatchObject({ timeToDetectMs: 1_000, timeToMitigateMs: 1_000 })
  })

  it('returns the grade records it is given, a human-graded one among them', async () => {
    const given = [
      must(
        parseWith(GradeRecordSchema)({
          component: 'lecture_quiz',
          lectureId: 'lecture-filmed',
          outcome: 'passed',
          gradedBy: 'api',
          gradedAt: 5,
        })
      ),
      must(
        parseWith(GradeRecordSchema)({
          component: 'prevention',
          exerciseId: 'outage-1-1',
          outcome: 'failed',
          commitSha: sampleSha,
          gradedBy: 'human',
          gradedAt: 6,
        })
      ),
    ]
    const client = create({ gradeRecords: given })

    expect(await client.listGradeRecords()).toEqual({ kind: 'ok', value: { grades: given } })
    expect(must(await client.getMe()).grades).toEqual([])
  })

  it('checks a finished postmortem, passes it and records a postmortem grade beside the outage', async () => {
    const client = create()
    const attemptId = await finishOutage(client)

    const checked = must(await client.submitPostmortem(attemptId, finishedPostmortem))
    expect(checked.attemptId).toBe(attemptId)
    expect(checked.outcome).toBe('passed')
    expect(checked.checks.map(({ id, passed }) => [id, passed])).toEqual([
      ['summary', true],
      ['impact', true],
      ['timeline', true],
      ['contributing-factors', true],
      ['action-items', true],
    ])

    const records = must(await client.listGradeRecords()).grades
    expect(records.map(({ component }) => component)).toEqual(['outage', 'postmortem'])
    expect(records[1]).toEqual({
      component: 'postmortem',
      exerciseId: outageId,
      outcome: 'passed',
      commitSha: sampleSha,
      gradedBy: 'api',
      gradedAt: checked.checkedAt,
    })
    expect(must(await client.getMe()).grades).toEqual([{ exerciseId: outageId, outcome: 'passed' }])
  })

  it('fails a postmortem with blank sections, and one whose timeline runs backwards', async () => {
    const client = create()
    const attemptId = await finishOutage(client)

    const blank = must(
      await client.submitPostmortem(attemptId, {
        summary: ' ',
        impact: '',
        timeline: [],
        contributingFactors: [''],
        actionItems: [{ description: ' ' }],
      })
    )
    expect(blank.outcome).toBe('failed')
    expect(blank.checks.every(({ passed }) => !passed)).toBe(true)

    const empty = must(
      await client.submitPostmortem(attemptId, {
        ...finishedPostmortem,
        contributingFactors: [],
        actionItems: [],
      })
    )
    expect(empty.checks.filter(({ passed }) => !passed).map(({ id }) => id)).toEqual([
      'contributing-factors',
      'action-items',
    ])

    const backwards = must(
      await client.submitPostmortem(attemptId, {
        ...finishedPostmortem,
        timeline: [...finishedPostmortem.timeline].reverse(),
      })
    )
    expect(backwards.outcome).toBe('failed')
    expect(backwards.checks.filter(({ passed }) => !passed).map(({ id }) => id)).toEqual([
      'timeline',
    ])

    const blankEntry = must(
      await client.submitPostmortem(attemptId, {
        ...finishedPostmortem,
        timeline: [{ at: START_TIME, description: '' }],
      })
    )
    expect(blankEntry.outcome).toBe('failed')

    const records = must(await client.listGradeRecords()).grades
    expect(records.map(({ component, outcome }) => [component, outcome])).toEqual([
      ['outage', 'passed'],
      ['postmortem', 'failed'],
      ['postmortem', 'failed'],
      ['postmortem', 'failed'],
      ['postmortem', 'failed'],
    ])
    expect(records[1]?.commitSha).toBeUndefined()
  })

  it('takes a postmortem and a rematch only for a graded attempt', async () => {
    const client = create()
    const running = must(await client.startAttempt(outageId))
    const comparison = {
      whereAiWasFaster: 'It read the deploy log in one step.',
      whereAiWasWrong: 'It was sure the database was down.',
    }

    const earlyPostmortem = await client.submitPostmortem(running.id, finishedPostmortem)
    expect(earlyPostmortem).toEqual({
      kind: 'err',
      error: { code: 'conflict', message: 'Cannot submit a postmortem while attempt is running' },
    })
    const earlyRematch = await client.submitRematch(running.id, comparison)
    expect(earlyRematch).toEqual({
      kind: 'err',
      error: { code: 'conflict', message: 'Cannot submit a rematch while attempt is running' },
    })

    const missingPostmortem = await client.submitPostmortem(unknownAttemptId, finishedPostmortem)
    expect(isErr(missingPostmortem)).toBe(true)
    if (missingPostmortem.kind === 'err') expect(missingPostmortem.error.code).toBe('not_found')
    const missingRematch = await client.submitRematch(unknownAttemptId, comparison)
    expect(isErr(missingRematch)).toBe(true)
    if (missingRematch.kind === 'err') expect(missingRematch.error.code).toBe('not_found')

    const badPostmortem = await client.submitPostmortem(running.id, {
      ...finishedPostmortem,
      commitSha: 'main',
    })
    expect(isErr(badPostmortem)).toBe(true)
    if (badPostmortem.kind === 'err') expect(badPostmortem.error.code).toBe('bad_request')
    const badRematch = await client.submitRematch(
      running.id,
      // @ts-expect-error -- a comparison with one half missing is what this case sends
      { whereAiWasFaster: 'x' }
    )
    expect(isErr(badRematch)).toBe(true)
    if (badRematch.kind === 'err') expect(badRematch.error.code).toBe('bad_request')

    must(await client.submitAttempt(running.id))
    const rematch = must(await client.submitRematch(running.id, comparison))
    expect(rematch.attemptId).toBe(running.id)
    expect(rematch.comparison).toEqual(comparison)
    expect(rematch.submittedAt).toBeGreaterThan(START_TIME)
    expect(must(await client.listGradeRecords()).grades.map(({ component }) => component)).toEqual([
      'outage',
    ])
  })

  it('reports prevention as not submitted until it is given a replay for the exercise', async () => {
    const caught = must(
      parseWith(PreventionStatusSchema)({
        exerciseId: 'outage-1-1',
        status: 'caught',
        commitSha: sampleSha,
        submittedAt: 10,
        verifiedAt: 20,
      })
    )
    const client = create({ prevention: [caught] })

    expect(await client.getPreventionStatus(outageId)).toEqual({ kind: 'ok', value: caught })
    expect(await client.getPreventionStatus(practiceId)).toEqual({
      kind: 'ok',
      value: { exerciseId: practiceId, status: 'not_submitted' },
    })
    expect(await create().getPreventionStatus(outageId)).toEqual({
      kind: 'ok',
      value: { exerciseId: outageId, status: 'not_submitted' },
    })
    const missing = await client.getPreventionStatus(unknownExerciseId)
    expect(isErr(missing)).toBe(true)
    if (missing.kind === 'err') expect(missing.error.code).toBe('not_found')
  })

  it('sums an act review from the outages graded in that act', async () => {
    const client = create()

    expect(await client.getActReview(actOneId)).toEqual({
      kind: 'ok',
      value: {
        actId: actOneId,
        outagesReviewed: 0,
        meanTimeToDetectMs: 0,
        meanTimeToMitigateMs: 0,
        pagesTaken: 0,
        budgetSpentPercent: 0,
        toilHours: 0,
      },
    })

    const first = must(await client.startAttempt(outageId))
    must(await client.acknowledgeAlert(first.id, errorRateAlertId))
    must(await client.submitAttempt(first.id))
    await finishOutage(client)
    await finishOutage(client, actFinalId)
    const practice = must(await client.startAttempt(practiceId))
    must(await client.submitAttempt(practice.id))

    const review = must(await client.getActReview(actOneId))
    expect(review).toMatchObject({
      actId: actOneId,
      outagesReviewed: 3,
      meanTimeToDetectMs: 1_000,
      meanTimeToMitigateMs: 1_333,
      pagesTaken: 4,
      toilHours: 0,
    })
    expect(review.budgetSpentPercent).toBeCloseTo(0.1653, 3)

    const missing = await client.getActReview(unknownActId)
    expect(isErr(missing)).toBe(true)
    if (missing.kind === 'err') expect(missing.error.code).toBe('not_found')
  })
})

describe.each(implementations)('ApiClient favors contract ($name)', ({ create }) => {
  it('lists no favors by default', async () => {
    expect(await create().listFavors()).toEqual({ kind: 'ok', value: { favors: [] } })
  })

  it('lists the favors it is given and keeps them out of every grade', async () => {
    const favors = (['ignored', 'declined_well', 'helped', 'taught'] as const).map(
      (outcome, index) =>
        must(
          parseWith(FavorRecordSchema)({
            id: `favor-${index}`,
            attemptId: 'attempt-1',
            coworkerId: 'support-lead',
            ask: 'Can you look at my dashboard query?',
            outcome,
            recordedAt: START_TIME + index,
          })
        )
    )
    const client = create({ favors })

    expect(await client.listFavors()).toEqual({ kind: 'ok', value: { favors } })
    expect(must(await client.getMe()).grades).toEqual([])
    expect(must(await client.listGradeRecords()).grades).toEqual([])
    expect(isOk(await client.startAttempt(outageId))).toBe(true)
  })
})

describe.each(implementations)('ApiClient video contract ($name)', ({ create }) => {
  const videos = [
    must(
      parseWith(VideoManifestEntrySchema)({
        kind: 'video',
        lectureId: 'lecture-filmed',
        durationMs: 420_000,
        chapters: [
          { title: 'What a pod is', startMs: 0 },
          { title: 'Why it restarts', startMs: 95_000 },
        ],
        captionsUrl: 'https://video.example.test/lecture-filmed/captions.vtt',
        transcriptUrl: 'https://video.example.test/lecture-filmed/transcript.md',
      })
    ),
    must(parseWith(VideoManifestEntrySchema)({ kind: 'brief', lectureId: 'lecture-brief' })),
  ]

  it('returns the manifest, with a brief-only entry for a lecture that has no video yet', async () => {
    expect(await create({ videos }).getVideoManifest()).toEqual({
      kind: 'ok',
      value: { entries: videos },
    })
  })

  it('signs a short-lived playback url for a filmed lecture, and a new one after it expires', async () => {
    const client = create({ videos })

    const first = must(await client.signPlayback(filmedLectureId))
    expect(first).toEqual({
      lectureId: filmedLectureId,
      url: `https://video.example.test/lecture-filmed/playlist.m3u8?expires=${START_TIME + 300_000}&signature=memory`,
      expiresAt: START_TIME + 300_000,
    })

    const second = must(await client.signPlayback(filmedLectureId))
    expect(second.expiresAt).toBe(START_TIME + 301_000)
    expect(second.url).not.toBe(first.url)
  })

  it('has no playback url for a brief-only or unknown lecture', async () => {
    const client = create({ videos })

    for (const lectureId of [briefLectureId, unknownLectureId]) {
      const signed = await client.signPlayback(lectureId)
      expect(isErr(signed)).toBe(true)
      if (signed.kind === 'err') expect(signed.error.code).toBe('not_found')
    }
  })

  it('grades lecture quizzes deterministically with unlimited retries and records lecture_quiz grades', async () => {
    const quizzes = [
      {
        lectureId: filmedLectureId,
        questions: [
          {
            id: 'q-1',
            prompt: 'What is an SLO?',
            options: [
              { id: 'opt-target', label: 'A reliability target over an SLI' },
              { id: 'opt-ticket', label: 'A support ticket queue' },
            ],
            correctOptionId: 'opt-target',
            explanation: 'An SLO sets a target over a user-facing SLI.',
          },
          {
            id: 'q-2',
            prompt: 'What happens when error budget runs low?',
            options: [
              { id: 'opt-slow', label: 'Slow risky releases and focus on reliability' },
              { id: 'opt-ignore', label: 'Delete alerts until next quarter' },
            ],
            correctOptionId: 'opt-slow',
            explanation:
              'Teams use error budget policy to balance release velocity and reliability.',
          },
        ],
      },
    ]
    const client = create({ quizzes })

    const failed = must(
      await client.submitLectureQuiz(filmedLectureId, {
        answers: [
          { questionId: 'q-1', selectedOptionId: 'opt-target' },
          { questionId: 'q-2', selectedOptionId: 'opt-ignore' },
        ],
      })
    )
    expect(failed.outcome).toBe('failed')
    expect(failed.correctCount).toBe(1)
    expect(failed.totalCount).toBe(2)
    expect(failed.results).toEqual([
      {
        questionId: 'q-1',
        selectedOptionId: 'opt-target',
        correct: true,
        explanation: 'An SLO sets a target over a user-facing SLI.',
      },
      {
        questionId: 'q-2',
        selectedOptionId: 'opt-ignore',
        correct: false,
        explanation: 'Teams use error budget policy to balance release velocity and reliability.',
      },
    ])

    const passed = must(
      await client.submitLectureQuiz(filmedLectureId, {
        answers: [
          { questionId: 'q-1', selectedOptionId: 'opt-target' },
          { questionId: 'q-2', selectedOptionId: 'opt-slow' },
        ],
      })
    )
    expect(passed.outcome).toBe('passed')
    expect(passed.correctCount).toBe(2)

    const records = must(await client.listGradeRecords()).grades
    expect(records).toEqual([
      {
        component: 'lecture_quiz',
        lectureId: filmedLectureId,
        outcome: 'failed',
        gradedBy: 'api',
        gradedAt: failed.gradedAt,
      },
      {
        component: 'lecture_quiz',
        lectureId: filmedLectureId,
        outcome: 'passed',
        gradedBy: 'api',
        gradedAt: passed.gradedAt,
      },
    ])
    expect(must(await client.getMe()).grades).toEqual([])

    const missingLecture = await client.submitLectureQuiz(unknownLectureId, {
      answers: [{ questionId: 'q-1', selectedOptionId: 'opt-target' }],
    })
    expect(isErr(missingLecture) && missingLecture.error.code).toBe('not_found')

    const incomplete = await client.submitLectureQuiz(filmedLectureId, {
      answers: [{ questionId: 'q-1', selectedOptionId: 'opt-target' }],
    })
    expect(isErr(incomplete) && incomplete.error.code).toBe('bad_request')

    const unknownOption = await client.submitLectureQuiz(filmedLectureId, {
      answers: [
        { questionId: 'q-1', selectedOptionId: 'opt-nope' },
        { questionId: 'q-2', selectedOptionId: 'opt-slow' },
      ],
    })
    expect(isErr(unknownOption) && unknownOption.error.code).toBe('bad_request')

    const duplicate = await client.submitLectureQuiz(filmedLectureId, {
      answers: [
        { questionId: 'q-1', selectedOptionId: 'opt-target' },
        { questionId: 'q-1', selectedOptionId: 'opt-target' },
      ],
    })
    expect(isErr(duplicate) && duplicate.error.code).toBe('bad_request')

    const unknownQuestion = await client.submitLectureQuiz(filmedLectureId, {
      answers: [
        { questionId: 'q-1', selectedOptionId: 'opt-target' },
        { questionId: 'q-99', selectedOptionId: 'opt-slow' },
      ],
    })
    expect(isErr(unknownQuestion) && unknownQuestion.error.code).toBe('bad_request')
  })
})

describe.each(implementations)('ApiClient entitlements contract ($name)', ({ create }) => {
  const entitlements = [
    must(parseWith(EntitlementSchema)({ capability: 'office_hours', grantedAt: START_TIME - 10 })),
    must(
      parseWith(EntitlementSchema)({
        capability: 'graded_finals',
        grantedAt: START_TIME - 10,
        expiresAt: START_TIME,
      })
    ),
  ]

  it('lists no entitlements by default, and the ones it is given', async () => {
    expect(await create().listEntitlements()).toEqual({ kind: 'ok', value: { entitlements: [] } })
    expect(await create({ entitlements }).listEntitlements()).toEqual({
      kind: 'ok',
      value: { entitlements },
    })
  })

  it('returns a checkout redirect for a capability not held or lapsed, and refuses one held', async () => {
    const client = create({ entitlements })

    expect(await client.createCheckoutSession({ capability: 'certificate review' })).toEqual({
      kind: 'ok',
      value: { url: 'https://billing.example.test/checkout?capability=certificate%20review' },
    })
    expect(await client.createCheckoutSession({ capability: 'graded_finals' })).toEqual({
      kind: 'ok',
      value: { url: 'https://billing.example.test/checkout?capability=graded_finals' },
    })
    expect(await client.createCheckoutSession({ capability: 'office_hours' })).toEqual({
      kind: 'err',
      error: { code: 'conflict', message: 'Already entitled to office_hours' },
    })

    const blank = await client.createCheckoutSession({ capability: '' })
    expect(isErr(blank)).toBe(true)
    if (blank.kind === 'err') expect(blank.error.code).toBe('bad_request')
  })

  it('returns a billing portal redirect and nothing else', async () => {
    expect(await create().createBillingPortalSession()).toEqual({
      kind: 'ok',
      value: { url: 'https://billing.example.test/portal' },
    })
  })
})

describe('createMemoryApiClient defaults', () => {
  it('lists every lecture in the outline as brief-only and reviews the acts it holds', async () => {
    const client = createMemoryApiClient()

    const manifest = must(await client.getVideoManifest())
    const lectures = must(loadOutline()).acts.flatMap((act) =>
      act.modules.flatMap((module) => module.lectures)
    )
    expect(manifest.entries).toEqual(lectures.map(({ id }) => ({ kind: 'brief', lectureId: id })))

    await finishOutage(client, mustExerciseId('outage-1-1'))
    const review = must(await client.getActReview(actOneId))
    expect(review.outagesReviewed).toBe(1)
    expect(must(await client.getActReview(must(parseActId('act-2')))).outagesReviewed).toBe(0)
  })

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

describe('createMemoryApiClient given the attempts an earlier client issued', () => {
  it('carries a running attempt on, and numbers new attempts and messages after the saved ones', async () => {
    const before = createMemoryApiClient()
    const practice = must(await before.startAttempt(mustExerciseId('practice-1-1-1')))
    must(await before.submitAttempt(practice.id))
    const outage = must(await before.startAttempt(mustExerciseId('outage-1-1')))
    const said = must(await before.postRoomMessage(outage.id, { body: 'Looking at web now.' }))
    const savedOutage = must(await before.getAttempt(outage.id))
    const savedPractice = must(await before.getAttempt(practice.id))

    const after = createMemoryApiClient({ attempts: [savedOutage, savedPractice] })

    expect(await after.getAttempt(outage.id)).toEqual({ kind: 'ok', value: savedOutage })
    const reply = must(await after.postRoomMessage(outage.id, { body: 'Rolled back.' }))
    expect(reply.id).not.toBe(said.id)

    const secondStart = await after.startAttempt(mustExerciseId('outage-1-1'))
    expect(isErr(secondStart) && secondStart.error.code).toBe('conflict')

    const again = must(
      await after.startAttempt(mustExerciseId('practice-1-1-1'), {
        mode: 'start',
        variantChoice: 'same',
      })
    )
    expect([practice.id, outage.id]).not.toContain(again.id)
    expect(again.state.variant).toBe(savedPractice.state.variant)

    const graded = must(await after.submitAttempt(outage.id))
    expect(graded.state.status).toBe('graded')
    expect(must(await after.getActReview(actOneId)).outagesReviewed).toBe(1)
  })

  it('keeps the grades, grade records and act review numbers of attempts graded before', async () => {
    const before = createMemoryApiClient()
    const practiceAttemptId = await finishOutage(before, mustExerciseId('practice-1-1-1'))
    const outageAttemptId = await finishOutage(before, mustExerciseId('outage-1-1'))
    const neverBegun = {
      id: mustAttemptId('saved-elsewhere'),
      state: notStarted(mustExerciseId('outage-1-3'), { pressure: 'module_final' }, 'variant-a'),
    }

    const after = createMemoryApiClient({
      attempts: [
        must(await before.getAttempt(outageAttemptId)),
        neverBegun,
        must(await before.getAttempt(practiceAttemptId)),
      ],
    })

    expect(await after.getMe()).toEqual(await before.getMe())
    expect(await after.listGradeRecords()).toEqual(await before.listGradeRecords())
    expect(await after.getActReview(actOneId)).toEqual(await before.getActReview(actOneId))
    expect(must(await after.startAttempt(mustExerciseId('outage-1-2'))).id).toBe(
      mustAttemptId('attempt-3')
    )
  })
})
