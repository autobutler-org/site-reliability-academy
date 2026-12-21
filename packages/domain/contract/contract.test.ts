import { describe, expect, it } from 'vitest'

import {
  ApiErrorSchema,
  AttemptIdSchema,
  AttemptSchema,
  AttemptStateSchema,
  ExerciseIdSchema,
  GradeSchema,
  LearnerIdSchema,
  LearnerSchema,
  MeResponseSchema,
  RestartPolicySchema,
  SeedSchema,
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

const begun = {
  ...assigned,
  startedAt: 1_700_000_000_000,
  alerts: [{ at: 1_700_000_001_000, name: 'HighErrorRate' }],
  messages: [{ at: 1_700_000_002_000, body: 'checking pods' }],
}

describe('wire contract ids', () => {
  it('accepts valid ids and seed and rejects invalid ones', () => {
    expect(LearnerIdSchema.safeParse('learner-1').success).toBe(true)
    expect(LearnerIdSchema.safeParse('').success).toBe(false)
    expect(ExerciseIdSchema.safeParse('outage-1-1').success).toBe(true)
    expect(ExerciseIdSchema.safeParse('').success).toBe(false)
    expect(AttemptIdSchema.safeParse('attempt-1').success).toBe(true)
    expect(AttemptIdSchema.safeParse('').success).toBe(false)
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

    expect(SubmitAttemptRequestSchema.safeParse({ note: '' }).success).toBe(true)
    expect(SubmitAttemptRequestSchema.safeParse({ note: 'fixed the probe' }).success).toBe(true)
    expect(SubmitAttemptRequestSchema.safeParse({}).success).toBe(false)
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
