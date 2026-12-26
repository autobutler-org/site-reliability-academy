import { parseAlertId, parseExerciseId, parseLectureId } from '@sra/domain/ids'
import { describe, expect, it } from 'vitest'

import { createApiConnection, parseApiConfig } from './config'
import type { FetchLike } from './http'
import { createMemoryApiClient } from './memory'

const NOW = 1_000_000

describe('parseApiConfig', () => {
  it.each([
    {},
    { VITE_API_BASE_URL: undefined },
    { VITE_API_BASE_URL: '' },
    { VITE_API_BASE_URL: '  ' },
  ])('defaults to the in-memory client when no base URL is set (%j)', (env) => {
    expect(parseApiConfig(env)).toEqual({ kind: 'ok', value: { mode: 'memory' } })
  })

  it.each([
    ['https://api.example.test', 'https://api.example.test'],
    ['https://api.example.test/v1//', 'https://api.example.test/v1'],
    [' https://api.example.test/ ', 'https://api.example.test'],
    ['http://localhost:8787', 'http://localhost:8787'],
    ['http://127.0.0.1:8787/', 'http://127.0.0.1:8787'],
  ])('selects the HTTP client for %s', (raw, baseUrl) => {
    expect(parseApiConfig({ VITE_API_BASE_URL: raw, BASE_URL: '/' })).toEqual({
      kind: 'ok',
      value: { mode: 'http', baseUrl },
    })
  })

  it.each([
    ['http://api.example.test', 'must use https, or http on localhost'],
    ['https://user:secret@api.example.test', 'must not carry credentials'],
    ['https://api.example.test/?token=abc', 'must not carry a query or a fragment'],
    ['https://api.example.test/#token', 'must not carry a query or a fragment'],
  ])('rejects %s', (raw, message) => {
    const parsed = parseApiConfig({ VITE_API_BASE_URL: raw })

    expect(parsed.kind).toBe('err')
    if (parsed.kind === 'err') expect(parsed.error.map((issue) => issue.message)).toEqual([message])
  })

  it.each([
    { VITE_API_BASE_URL: 'not a url' },
    { VITE_API_BASE_URL: 'ftp://api.example.test' },
    { VITE_API_BASE_URL: 'javascript:alert(1)' },
    { VITE_API_BASE_URL: 42 },
    null,
  ])('rejects %j', (env) => {
    expect(parseApiConfig(env).kind).toBe('err')
  })
})

describe('createApiConnection', () => {
  it('gives the in-memory client and no sign-in link when no API is configured', async () => {
    const calls: string[] = []
    const connection = createApiConnection(
      { mode: 'memory' },
      {
        now: () => NOW,
        fetch: async (url) => {
          calls.push(url)
          return new Response('{}')
        },
      }
    )

    expect(connection.signInUrl).toBeUndefined()
    expect((await connection.client.getMe()).kind).toBe('ok')
    expect(calls).toEqual([])
  })

  it('hands the attempts saved in this browser to the in-memory client', async () => {
    const deps = { now: () => NOW, fetch: async () => new Response('{}') }
    const exerciseId = parseExerciseId('outage-1-1')
    if (exerciseId.kind === 'err') throw new Error('Bad exercise id')

    const first = createApiConnection({ mode: 'memory' }, deps).client
    const started = await first.startAttempt(exerciseId.value)
    if (started.kind === 'err') throw new Error(started.error.message)

    const reloaded = createApiConnection(
      { mode: 'memory' },
      { ...deps, savedAttempts: [started.value] }
    ).client
    expect(await reloaded.getAttempt(started.value.id)).toEqual(started)
  })

  it('hands the grade records saved in this browser to the in-memory client, after the ones its attempts give', async () => {
    const deps = { now: () => NOW, fetch: async () => new Response('{}') }
    const exerciseId = parseExerciseId('outage-1-1')
    if (exerciseId.kind === 'err') throw new Error('Bad exercise id')
    const postmortem = {
      component: 'postmortem',
      exerciseId: exerciseId.value,
      outcome: 'passed',
      commitSha: 'a'.repeat(40),
      gradedBy: 'api',
      gradedAt: NOW,
    } as const

    const first = createApiConnection({ mode: 'memory' }, deps).client
    const started = await first.startAttempt(exerciseId.value)
    if (started.kind === 'err') throw new Error(started.error.message)
    const graded = await first.submitAttempt(started.value.id)
    if (graded.kind === 'err') throw new Error(graded.error.message)

    const reloaded = createApiConnection(
      { mode: 'memory' },
      { ...deps, savedAttempts: [graded.value], savedGradeRecords: [postmortem] }
    ).client
    const listed = await reloaded.listGradeRecords()
    expect(listed.kind === 'ok' && listed.value.grades).toEqual([
      expect.objectContaining({ component: 'outage', exerciseId: exerciseId.value }),
      postmortem,
    ])
  })

  it('never hands saved records to the HTTP client: the API answers for them', async () => {
    const lectureId = parseLectureId('lecture-1-1-1')
    if (lectureId.kind === 'err') throw new Error('Bad lecture id')
    const connection = createApiConnection(
      { mode: 'http', baseUrl: 'https://api.example.test' },
      {
        now: () => NOW,
        fetch: async () => new Response('{"grades":[]}'),
        savedGradeRecords: [
          {
            component: 'lecture_quiz',
            lectureId: lectureId.value,
            outcome: 'passed',
            gradedBy: 'api',
            gradedAt: NOW,
          },
        ],
      }
    )

    expect(await connection.client.listGradeRecords()).toEqual({
      kind: 'ok',
      value: { grades: [] },
    })
  })

  it('gives an HTTP client on the configured base URL, and a sign-in link with no parameters', async () => {
    const calls: { readonly url: string; readonly init?: RequestInit }[] = []
    const fetch: FetchLike = async (url, init) => {
      calls.push({ url, init })
      return new Response('{"code":"unauthorized","message":"Sign in required"}', { status: 401 })
    }
    const connection = createApiConnection(
      { mode: 'http', baseUrl: 'https://api.example.test' },
      { now: () => NOW, fetch }
    )

    expect(connection.signInUrl).toBe('https://api.example.test/auth/github')
    expect(await connection.client.getSession()).toEqual({
      kind: 'err',
      error: { code: 'unauthorized', message: 'Sign in required' },
    })
    expect(calls.map(({ url, init }) => `${init?.method} ${url} ${init?.credentials}`)).toEqual([
      'GET https://api.example.test/session include',
    ])
  })
})

describe('Act II shift alert grading in the in-memory client', () => {
  const mustOk = <T>(
    result:
      { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'err'; readonly error: unknown }
  ): T => {
    if (result.kind === 'err') throw new Error(`Unexpected err: ${JSON.stringify(result.error)}`)
    return result.value
  }

  it.each([
    {
      exerciseId: 'outage-2-8',
      actionable: ['alert-2-8-billing-5xx', 'alert-2-8-search-latency'],
      noise: 'alert-2-8-backup-cpu',
    },
    {
      exerciseId: 'final-2',
      actionable: ['alert-final-2-checkout-burn', 'alert-final-2-tls-verify'],
      noise: 'alert-final-2-snapshot-cpu',
    },
  ])(
    '$exerciseId fires three pages (one noise), fails if the noise page is answered, and passes when actionable pages are acked and noise is silenced',
    async ({ exerciseId: rawId, actionable, noise }) => {
      const exerciseId = mustOk(parseExerciseId(rawId))
      const noiseId = mustOk(parseAlertId(noise))
      const actionableIds = actionable.map((id) => mustOk(parseAlertId(id)))

      const apiFailAllAck = createMemoryApiClient()
      const first = mustOk(await apiFailAllAck.startAttempt(exerciseId))
      const listed = mustOk(await apiFailAllAck.listAlerts(first.id))
      expect(listed.alerts).toHaveLength(3)
      for (const alert of listed.alerts) {
        mustOk(await apiFailAllAck.acknowledgeAlert(first.id, alert.id))
      }
      const answeredAll = mustOk(await apiFailAllAck.submitAttempt(first.id))
      expect(answeredAll.state.status === 'graded' && answeredAll.state.outcome).toBe('failed')

      const apiPass = createMemoryApiClient()
      const second = mustOk(await apiPass.startAttempt(exerciseId))
      for (const id of actionableIds) {
        mustOk(await apiPass.acknowledgeAlert(second.id, id))
      }
      mustOk(
        await apiPass.silenceAlert(second.id, noiseId, {
          durationMs: 30 * 60_000,
          reason: 'Scheduled nightly snapshot with no customer traffic.',
        })
      )
      const triaged = mustOk(await apiPass.submitAttempt(second.id))
      expect(triaged.state.status === 'graded' && triaged.state.outcome).toBe('passed')
    }
  )
})

describe('Cluster exercise grading in the in-memory client', () => {
  const mustOk = <T>(
    result:
      { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'err'; readonly error: unknown }
  ): T => {
    if (result.kind === 'err') throw new Error(`Unexpected err: ${JSON.stringify(result.error)}`)
    return result.value
  }

  it.each(['practice-3-1-1', 'outage-3-1', 'final-3', 'outage-4-1', 'final-4'])(
    '%s fails without a runner report or with unresolved symptoms, and passes only after a cleared runner report',
    async (rawId) => {
      const exerciseId = mustOk(parseExerciseId(rawId))

      const noReportApi = createMemoryApiClient()
      const noReportAttempt = mustOk(await noReportApi.startAttempt(exerciseId))
      const noReportGraded = mustOk(await noReportApi.submitAttempt(noReportAttempt.id))
      expect(noReportGraded.state.status === 'graded' && noReportGraded.state.outcome).toBe(
        'failed'
      )

      const emptyReportApi = createMemoryApiClient()
      const emptyAttempt = mustOk(await emptyReportApi.startAttempt(exerciseId))
      const emptyToken = mustOk(await emptyReportApi.issueRunnerToken(emptyAttempt.id))
      mustOk(await emptyReportApi.reportRunner(emptyToken.token, { observedAt: 1, symptoms: [] }))
      const emptyGraded = mustOk(await emptyReportApi.submitAttempt(emptyAttempt.id))
      expect(emptyGraded.state.status === 'graded' && emptyGraded.state.outcome).toBe('failed')

      const activeApi = createMemoryApiClient()
      const activeAttempt = mustOk(await activeApi.startAttempt(exerciseId))
      const activeToken = mustOk(await activeApi.issueRunnerToken(activeAttempt.id))
      mustOk(
        await activeApi.reportRunner(activeToken.token, {
          observedAt: 1,
          symptoms: [
            { id: 'build-reproducible', state: 'absent' },
            { id: 'artifact-pinned', state: 'present' },
          ],
        })
      )
      const activeGraded = mustOk(await activeApi.submitAttempt(activeAttempt.id))
      expect(activeGraded.state.status === 'graded' && activeGraded.state.outcome).toBe('failed')

      const pendingApi = createMemoryApiClient()
      const pendingAttempt = mustOk(await pendingApi.startAttempt(exerciseId))
      const pendingToken = mustOk(await pendingApi.issueRunnerToken(pendingAttempt.id))
      mustOk(
        await pendingApi.reportRunner(pendingToken.token, {
          observedAt: 1,
          symptoms: [{ id: 'runner-report', state: 'unknown' }],
        })
      )
      const pendingGraded = mustOk(await pendingApi.submitAttempt(pendingAttempt.id))
      expect(pendingGraded.state.status === 'graded' && pendingGraded.state.outcome).toBe('failed')

      const clearedApi = createMemoryApiClient()
      const clearedAttempt = mustOk(await clearedApi.startAttempt(exerciseId))
      const clearedToken = mustOk(await clearedApi.issueRunnerToken(clearedAttempt.id))
      mustOk(
        await clearedApi.reportRunner(clearedToken.token, {
          observedAt: 1,
          symptoms: [{ id: 'build-reproducible', state: 'absent' }],
        })
      )
      const clearedGraded = mustOk(await clearedApi.submitAttempt(clearedAttempt.id))
      expect(clearedGraded.state.status === 'graded' && clearedGraded.state.outcome).toBe('passed')
    }
  )

  it('requires a cleared runner report when a runsIn: both exercise falls back to the cluster runner', async () => {
    const exerciseId = mustOk(parseExerciseId('outage-e-1'))

    const browserApi = createMemoryApiClient()
    const browserAttempt = mustOk(await browserApi.startAttempt(exerciseId))
    const browserGraded = mustOk(await browserApi.submitAttempt(browserAttempt.id))
    expect(browserGraded.state.status === 'graded' && browserGraded.state.outcome).toBe('passed')

    const clusterApi = createMemoryApiClient()
    const clusterAttempt = mustOk(await clusterApi.startAttempt(exerciseId))
    const token = mustOk(await clusterApi.issueRunnerToken(clusterAttempt.id))
    const withoutReport = mustOk(await clusterApi.submitAttempt(clusterAttempt.id))
    expect(withoutReport.state.status === 'graded' && withoutReport.state.outcome).toBe('failed')

    const secondAttempt = mustOk(await clusterApi.startAttempt(exerciseId))
    const secondToken = mustOk(await clusterApi.issueRunnerToken(secondAttempt.id))
    expect(secondToken.token).not.toBe(token.token)
    mustOk(
      await clusterApi.reportRunner(secondToken.token, {
        observedAt: 2,
        symptoms: [{ id: 'cluster-healthy', state: 'absent' }],
      })
    )
    const withClearedReport = mustOk(await clusterApi.submitAttempt(secondAttempt.id))
    expect(withClearedReport.state.status === 'graded' && withClearedReport.state.outcome).toBe(
      'passed'
    )
  })
})
