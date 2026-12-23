import {
  StartAttemptRequestSchema,
  SubmitAttemptRequestSchema,
  type ApiError,
  type AttemptId,
  type ExerciseId,
  type Outcome,
} from '@sra/domain/contract'
import { parseAttemptId, parseExerciseId, parseLearnerId } from '@sra/domain/ids'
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

const createStubServerFetch = (backing: ApiClient): FetchLike => {
  return async (input, init) => {
    const method = init?.method ?? 'GET'
    const url = new URL(input)
    const path = url.pathname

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
