import type { AttemptId, ExerciseId, WireError } from '@sra/domain/contract'
import { parseAttemptId, parseExerciseId } from '@sra/domain/ids'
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

const respond = (body: string, status = 200): FetchLike =>
  vi.fn(async () => new Response(body, { status }))

describe('createHttpApiClient', () => {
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
      fetch: fetchStub,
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
      fetch: respond(JSON.stringify(body), status),
    })

    const result = await client.getMe()
    expect(result).toEqual({ kind: 'err', error: body })
  })
})
