import type { AlertId, AttemptId, ExerciseId, WireError } from '@sra/domain/contract'
import {
  parseActId,
  parseAlertId,
  parseAttemptId,
  parseExerciseId,
  parseLectureId,
} from '@sra/domain/ids'
import { isErr, isOk } from '@sra/domain/result'
import { describe, expect, it, vi } from 'vitest'

import { createHttpApiClient, type FetchLike } from './http'

const exerciseId = (raw: string): ExerciseId => {
  const parsed = parseExerciseId(raw)
  if (parsed.kind === 'err') throw new Error(`Bad exercise id: ${raw}`)
  return parsed.value
}

const attemptId = (raw: string): AttemptId => {
  const parsed = parseAttemptId(raw)
  if (parsed.kind === 'err') throw new Error(`Bad attempt id: ${raw}`)
  return parsed.value
}

const alertId = (raw: string): AlertId => {
  const parsed = parseAlertId(raw)
  if (parsed.kind === 'err') throw new Error(`Bad alert id: ${raw}`)
  return parsed.value
}

const NOW = 1_000_000

const sessionBody = (token: string, expiresAt: number): string =>
  JSON.stringify({
    learner: { id: 'learner-http', displayName: 'Grace Hopper', seed: 7 },
    github: { id: 7, login: 'grace', avatarUrl: 'https://avatars.example.test/grace.png' },
    fork: { status: 'not_connected' },
    csrf: { token, headerName: 'X-CSRF-Token', expiresAt },
    expiresAt,
  })

const withSession =
  (inner: FetchLike): FetchLike =>
  async (url, init) =>
    url.endsWith('/session') ? new Response(sessionBody('csrf-1', NOW + 60_000)) : inner(url, init)

const respond = (body: string, status = 200): FetchLike =>
  vi.fn(async () => new Response(body, { status }))

describe('createHttpApiClient', () => {
  it('sends each incident console request to its path, with the runner token as the bearer', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const client = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: withSession(async (url, init) => {
        calls.push({ url, init })
        return new Response('{}', { status: 200 })
      }),
      headers: { Authorization: 'Bearer session', 'X-Trace': 'abc' },
    })
    const attempt = attemptId('attempt/1')
    const alert = alertId('alert 1')

    await client.listAlerts(attempt)
    await client.acknowledgeAlert(attempt, alert)
    await client.silenceAlert(attempt, alert, { durationMs: 60_000, reason: 'Flapping' })
    await client.postRoomMessage(attempt, { body: 'hello' })
    await client.issueRunnerToken(attempt)
    await client.reportRunner('runner-token-1', { observedAt: 1, symptoms: [] })
    await client.ingestAlertmanager('runner-token-1', {
      version: '4',
      status: 'firing',
      alerts: [],
    })

    expect(calls.map(({ url, init }) => `${init?.method} ${url}`)).toEqual([
      'GET https://api.example.com/attempts/attempt%2F1/alerts',
      'POST https://api.example.com/attempts/attempt%2F1/alerts/alert%201/ack',
      'POST https://api.example.com/attempts/attempt%2F1/alerts/alert%201/silence',
      'POST https://api.example.com/attempts/attempt%2F1/room',
      'POST https://api.example.com/attempts/attempt%2F1/runner-token',
      'POST https://api.example.com/runner/report',
      'POST https://api.example.com/ingest/alertmanager',
    ])
    expect(calls.map(({ init }) => init?.body)).toEqual([
      undefined,
      undefined,
      '{"durationMs":60000,"reason":"Flapping"}',
      '{"body":"hello"}',
      undefined,
      '{"observedAt":1,"symptoms":[]}',
      '{"version":"4","status":"firing","alerts":[]}',
    ])
    expect(calls.map(({ init }) => new Headers(init?.headers).get('Authorization'))).toEqual([
      'Bearer session',
      'Bearer session',
      'Bearer session',
      'Bearer session',
      'Bearer session',
      'Bearer runner-token-1',
      'Bearer runner-token-1',
    ])
    expect(new Headers(calls[5]?.init?.headers).get('X-Trace')).toBe('abc')
  })

  it('sends each account, grading, video and billing request to its path with its body', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const client = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: withSession(async (url, init) => {
        calls.push({ url, init })
        return new Response('{}', { status: 200 })
      }),
    })
    const attempt = attemptId('attempt/1')
    const act = parseActId('act 1')
    const lecture = parseLectureId('lecture/1')
    if (act.kind === 'err' || lecture.kind === 'err') throw new Error('Bad act or lecture id')
    const comparison = { whereAiWasFaster: 'a', whereAiWasWrong: 'b' }
    const postmortem = {
      summary: 's',
      impact: 'i',
      timeline: [],
      contributingFactors: [],
      actionItems: [],
    }

    await client.logout()
    await client.logoutAll()
    await client.deleteAccount({ confirmLogin: 'ada' })
    await client.listGradeRecords()
    await client.submitPostmortem(attempt, postmortem)
    await client.submitRematch(attempt, comparison)
    await client.getPreventionStatus(exerciseId('ex/1'))
    await client.getActReview(act.value)
    await client.listFavors()
    await client.getVideoManifest()
    await client.signPlayback(lecture.value)
    await client.listEntitlements()
    await client.createCheckoutSession({ capability: 'office_hours' })
    await client.createBillingPortalSession()

    expect(calls.map(({ url, init }) => `${init?.method} ${url}`)).toEqual([
      'POST https://api.example.com/auth/logout',
      'POST https://api.example.com/auth/logout-all',
      'DELETE https://api.example.com/me',
      'GET https://api.example.com/me/grades',
      'POST https://api.example.com/attempts/attempt%2F1/postmortem',
      'POST https://api.example.com/attempts/attempt%2F1/rematch',
      'GET https://api.example.com/exercises/ex%2F1/prevention',
      'GET https://api.example.com/acts/act%201/review',
      'GET https://api.example.com/me/favors',
      'GET https://api.example.com/videos',
      'POST https://api.example.com/lectures/lecture%2F1/playback',
      'GET https://api.example.com/me/entitlements',
      'POST https://api.example.com/billing/checkout',
      'POST https://api.example.com/billing/portal',
    ])
    expect(calls.map(({ init }) => init?.body)).toEqual([
      '{}',
      '{}',
      '{"confirmLogin":"ada"}',
      undefined,
      JSON.stringify(postmortem),
      JSON.stringify(comparison),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      '{"capability":"office_hours"}',
      undefined,
    ])
  })

  it('rejects a billing redirect that carries anything beside the url', async () => {
    const client = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: withSession(
        respond(JSON.stringify({ url: 'https://billing.example.test/x', last4: '0000' }))
      ),
    })

    const checkout = await client.createCheckoutSession({ capability: 'office_hours' })
    expect(isErr(checkout)).toBe(true)
    if (checkout.kind === 'err') expect(checkout.error.code).toBe('invalid_response')
    const portal = await client.createBillingPortalSession()
    expect(isErr(portal)).toBe(true)
    if (portal.kind === 'err') expect(portal.error.code).toBe('invalid_response')
  })

  it('normalizes trailing slashes, encodes path segments, and forwards custom headers', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const fetchStub: FetchLike = async (url, init) => {
      calls.push({ url, init })
      return new Response(
        JSON.stringify({
          id: 'attempt/1',
          state: {
            status: 'running',
            exerciseId: 'ex/1',
            policy: { pressure: 'practice' },
            variant: 'variant-a',
            restarts: 0,
            startedAt: 100,
            alerts: [],
            messages: [],
          },
        }),
        { status: 200 }
      )
    }

    const client = createHttpApiClient({
      baseUrl: 'https://api.example.com/v1///',
      now: () => NOW,
      fetch: withSession(fetchStub),
      headers: { Authorization: 'Bearer token-123' },
    })

    const result = await client.startAttempt(exerciseId('ex/1'), { mode: 'start' })
    expect(isOk(result)).toBe(true)
    expect(calls[0]?.url).toBe('https://api.example.com/v1/exercises/ex%2F1/attempts')
    expect(calls[0]?.init?.method).toBe('POST')
    expect(calls[0]?.init?.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: 'Bearer token-123',
      'X-CSRF-Token': 'csrf-1',
    })

    const fetched = await client.getAttempt(attemptId('attempt/1'))
    expect(isOk(fetched)).toBe(true)
    expect(calls[1]?.url).toBe('https://api.example.com/v1/attempts/attempt%2F1')
    expect(calls[1]?.init?.headers).toEqual({
      Accept: 'application/json',
      Authorization: 'Bearer token-123',
    })
  })

  it('returns a network error when fetch rejects with an Error or non-Error value', async () => {
    const clientError = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: async () => {
        throw new Error('connection refused')
      },
    })
    const first = await clientError.getMe()
    expect(first).toEqual({
      kind: 'err',
      error: { code: 'network', message: 'connection refused' },
    })

    const clientString = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: async () => {
        throw 'offline'
      },
    })
    const second = await clientString.getMe()
    expect(second).toEqual({
      kind: 'err',
      error: { code: 'network', message: 'Network request failed' },
    })
  })

  it('returns invalid_response when body reading fails or JSON is malformed', async () => {
    const brokenBody = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: async () => {
        const res = new Response('ok', { status: 200 })
        vi.spyOn(res, 'text').mockRejectedValueOnce(new Error('stream aborted'))
        return res
      },
    })
    const readFailed = await brokenBody.getMe()
    expect(readFailed).toEqual({
      kind: 'err',
      error: { code: 'invalid_response', status: 200, message: 'stream aborted' },
    })

    const htmlError = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: respond('<html>502 Bad Gateway</html>', 502),
    })
    const badJson = await htmlError.getMe()
    expect(isErr(badJson)).toBe(true)
    if (badJson.kind === 'err') {
      expect(badJson.error.code).toBe('invalid_response')
      if (badJson.error.code === 'invalid_response') expect(badJson.error.status).toBe(502)
    }
  })

  it('returns invalid_response when a 2xx response fails schema validation', async () => {
    const client = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: respond(JSON.stringify({ learner: { id: '' }, grades: [] }), 200),
    })

    const result = await client.getMe()
    expect(isErr(result)).toBe(true)
    if (result.kind === 'err') {
      expect(result.error.code).toBe('invalid_response')
      if (result.error.code === 'invalid_response') {
        expect(result.error.status).toBe(200)
        expect(result.error.message).toContain('learner')
      }
    }

    const rootMismatch = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: respond('null', 200),
    })
    const rootResult = await rootMismatch.getMe()
    expect(isErr(rootResult)).toBe(true)
    if (rootResult.kind === 'err' && rootResult.error.code === 'invalid_response') {
      expect(rootResult.error.message).toContain('(root)')
    }
  })

  it('returns invalid_response when a non-2xx JSON body does not match WireErrorSchema', async () => {
    const client = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: respond(JSON.stringify({ error: 'something went wrong' }), 500),
    })

    const result = await client.getMe()
    expect(isErr(result)).toBe(true)
    if (result.kind === 'err') {
      expect(result.error).toEqual({
        code: 'invalid_response',
        status: 500,
        message: 'Error response did not match API error contract (HTTP 500)',
      })
    }
  })

  it.each<{ readonly status: number; readonly body: WireError }>([
    { status: 401, body: { code: 'unauthorized', message: 'sign in required' } },
    { status: 403, body: { code: 'forbidden', message: 'module locked' } },
    { status: 404, body: { code: 'not_found', message: 'missing' } },
    { status: 400, body: { code: 'bad_request', message: 'invalid payload' } },
    { status: 409, body: { code: 'conflict', message: 'already running' } },
    {
      status: 409,
      body: { code: 'restart_limit_reached', message: 'limit reached', restartLimit: 2 },
    },
    { status: 500, body: { code: 'server_error', message: 'boom' } },
  ])('parses structured HTTP $status $body.code wire errors', async ({ status, body }) => {
    const client = createHttpApiClient({
      baseUrl: 'https://api.example.com',
      now: () => NOW,
      fetch: respond(JSON.stringify(body), status),
    })

    const result = await client.getMe()
    expect(result).toEqual({ kind: 'err', error: body })
  })

  describe('the session cookie and the CSRF token', () => {
    type Call = { readonly url: string; readonly init?: RequestInit }

    const recordingServer = (
      state: { now: number; issued: number; signedIn: boolean } = {
        now: NOW,
        issued: 0,
        signedIn: true,
      }
    ) => {
      const calls: Call[] = []
      const fetch: FetchLike = async (url, init) => {
        calls.push({ url, init })
        if (!url.endsWith('/session')) return new Response('{"sessionsEnded":1}')
        if (!state.signedIn) {
          return new Response('{"code":"unauthorized","message":"Sign in required"}', {
            status: 401,
          })
        }
        state.issued += 1
        return new Response(sessionBody(`csrf-${state.issued}`, state.now + 60_000))
      }
      const client = createHttpApiClient({
        baseUrl: 'https://api.example.com',
        now: () => state.now,
        fetch,
      })
      return { calls, client, state }
    }

    const csrfOf = (call: Call | undefined): string | null =>
      new Headers(call?.init?.headers).get('X-CSRF-Token')

    const line = ({ url, init }: Call): string =>
      `${init?.method} ${new URL(url).pathname} ${init?.credentials}`

    it('sends the cookie on every request and the CSRF header on POST and DELETE alone', async () => {
      const { calls, client } = recordingServer()

      await client.getMe()
      await client.logoutAll()
      await client.deleteAccount({ confirmLogin: 'grace' })

      expect(calls.map(line)).toEqual([
        'GET /me include',
        'GET /session include',
        'POST /auth/logout-all include',
        'GET /session include',
        'DELETE /me include',
      ])
      expect(calls.map(csrfOf)).toEqual([null, null, 'csrf-1', null, 'csrf-2'])
    })

    it('reuses the token it was given until it expires or the session ends', async () => {
      const { calls, client, state } = recordingServer()
      const attempt = attemptId('attempt-1')

      await client.getSession()
      await client.issueRunnerToken(attempt)
      await client.issueRunnerToken(attempt)
      state.now += 60_000
      await client.issueRunnerToken(attempt)
      await client.logout()
      await client.issueRunnerToken(attempt)

      expect(calls.map((call) => `${line(call)} ${csrfOf(call)}`)).toEqual([
        'GET /session include null',
        'POST /attempts/attempt-1/runner-token include csrf-1',
        'POST /attempts/attempt-1/runner-token include csrf-1',
        'GET /session include null',
        'POST /attempts/attempt-1/runner-token include csrf-2',
        'POST /auth/logout include csrf-2',
        'GET /session include null',
        'POST /attempts/attempt-1/runner-token include csrf-3',
      ])
    })

    it('never sends a mutation it has no CSRF token for', async () => {
      const { calls, client } = recordingServer({ now: NOW, issued: 0, signedIn: false })

      expect(await client.logout()).toEqual({
        kind: 'err',
        error: { code: 'unauthorized', message: 'Sign in required' },
      })
      expect(calls.map(line)).toEqual(['GET /session include'])
    })

    it('sends a runner token call with neither the cookie nor a CSRF token', async () => {
      const { calls, client } = recordingServer()

      await client.reportRunner('runner-token-1', { observedAt: 1, symptoms: [] })
      await client.ingestAlertmanager('runner-token-1', {
        version: '4',
        status: 'firing',
        alerts: [],
      })

      expect(calls.map(line)).toEqual([
        'POST /runner/report omit',
        'POST /ingest/alertmanager omit',
      ])
      expect(calls.map(csrfOf)).toEqual([null, null])
    })

    it('keeps the CSRF token out of every URL and out of browser storage', async () => {
      const { calls, client } = recordingServer()

      await client.logout()

      expect(calls.some(({ url }) => url.includes('csrf-1'))).toBe(false)
      expect(JSON.stringify(client)).not.toContain('csrf-1')
    })
  })
})
