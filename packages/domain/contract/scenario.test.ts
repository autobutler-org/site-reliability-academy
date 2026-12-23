import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'

import {
  AnswerKeyContentSchema,
  AnswerKeySchema,
  SampleMarkSchema,
  type AnswerKey,
} from './answerKey'
import * as contract from './index'
import {
  AlertSchema,
  ErrorBudgetScoreSchema,
  LearnerScenarioBriefSchema,
  ScenarioPackSchema,
  TimelineEventSchema,
  VariantIdSchema,
  type LearnerScenarioBrief,
  type ScenarioPack,
} from './index'

const coworker = { kind: 'stakeholder', id: 'sample-coworker', name: 'Sam', role: 'Engineer' }

const alert = {
  id: 'sample-alert',
  name: 'HighErrorRate',
  labels: { alertname: 'HighErrorRate' },
  annotations: { summary: 'Checkout is failing', description: '5% of requests fail' },
  severity: 'critical',
}

const timeline = [
  { kind: 'traffic', atMs: 0, multiplier: 2 },
  { kind: 'vendor', atMs: 0, vendor: 'sample-vendor', status: 'down' },
  { kind: 'coworker_action', atMs: 10, coworker, action: 'rollout', description: 'Rolls out.' },
  { kind: 'alert', atMs: 20, alert },
  { kind: 'stakeholder_message', atMs: 30, sender: coworker, body: 'Is checkout down?' },
]

const variant = {
  id: 'sample-a',
  sample: true,
  seed: 7,
  fault: { kind: 'bad-rollout', target: 'deployment/checkout', parameters: { replicas: '0' } },
}

const pack = {
  exerciseId: 'sample-outage',
  runsIn: 'both',
  runtime: { memoryBudgetMb: 512, telemetry: 'simulated' },
  slo: { target: 0.999, windowMs: 2_592_000_000 },
  variants: [variant, { ...variant, id: 'sample-b', seed: 8 }],
  timeline,
  hintLadder: [
    { id: 'first', text: 'Look at what changed.' },
    { id: 'second', text: 'Look at the rollout.' },
  ],
}

const brief = {
  exerciseId: pack.exerciseId,
  variantId: variant.id,
  runsIn: pack.runsIn,
  runtime: pack.runtime,
  slo: pack.slo,
}

const key = {
  exerciseId: pack.exerciseId,
  variantId: variant.id,
  sample: true,
  causalChain: [{ cause: 'A rollout set replicas to 0.', effect: 'Checkout has no pods.' }],
  evidence: [
    { kind: 'query', query: 'kube_deployment_spec_replicas', shows: 'Replicas dropped to 0.' },
    { kind: 'observation', where: 'The rollout history', shows: 'A new revision.' },
  ],
  redHerrings: [
    { kind: 'noise_alert', alertId: 'sample-noise', why: 'It fires every night.' },
    { kind: 'distraction', description: 'A slow dashboard.', why: 'It is always slow.' },
  ],
  mitigation: [{ symptomId: 'checkout-errors', description: 'Checkout answers again.' }],
  rubric: [{ id: 'names-the-rollout', description: 'Names the rollout.' }],
}

const issuesOf = (schema: z.ZodType, raw: unknown): readonly string[] => {
  const parsed = schema.safeParse(raw)
  return parsed.success
    ? []
    : parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
}

describe('ScenarioPackSchema', () => {
  it('accepts a pack with every kind of timeline event', () => {
    const parsed = ScenarioPackSchema.safeParse(pack)

    expect(parsed.success && parsed.data).toEqual(pack)
    expect(timeline.map((event) => TimelineEventSchema.safeParse(event).success)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ])
  })

  it('accepts a pack with no timeline and no hints', () => {
    expect(issuesOf(ScenarioPackSchema, { ...pack, timeline: [], hintLadder: [] })).toEqual([])
  })

  it.each([
    ['no variants', { variants: [] }],
    ['a runtime it does not know', { runsIn: 'mainframe' }],
    ['a telemetry mode it does not know', { runtime: { ...pack.runtime, telemetry: 'psychic' } }],
    ['no memory budget', { runtime: { ...pack.runtime, memoryBudgetMb: 0 } }],
    ['an SLO target of 100%', { slo: { ...pack.slo, target: 1 } }],
    ['an SLO target of 0%', { slo: { ...pack.slo, target: 0 } }],
    ['an empty error-budget window', { slo: { ...pack.slo, windowMs: 0 } }],
    ['an event of an unknown kind', { timeline: [{ kind: 'meteor', atMs: 0 }] }],
    ['an event before the attempt starts', { timeline: [{ ...timeline[0], atMs: -1 }] }],
    ['a blank hint', { hintLadder: [{ id: 'first', text: '  ' }] }],
    ['a fault kind that is not a slug', { variants: [{ ...variant, fault: { kind: 'Bad!' } }] }],
    ['a seed that is not a uint32', { variants: [{ ...variant, seed: -1 }] }],
    ['a variant with no sample mark', { variants: [{ ...variant, sample: undefined }] }],
  ])('rejects %s', (_, change) => {
    expect(ScenarioPackSchema.safeParse({ ...pack, ...change }).success).toBe(false)
  })

  it('names a repeated variant id', () => {
    expect(issuesOf(ScenarioPackSchema, { ...pack, variants: [variant, variant] })).toEqual([
      'variants.1.id: duplicate variant id',
    ])
  })

  it('names a repeated hint id', () => {
    const [first] = pack.hintLadder

    expect(issuesOf(ScenarioPackSchema, { ...pack, hintLadder: [first, first] })).toEqual([
      'hintLadder.1.id: duplicate hint id',
    ])
  })

  it('names a timeline event that is out of time order', () => {
    expect(issuesOf(ScenarioPackSchema, { ...pack, timeline: [...timeline].reverse() })).toEqual([
      'timeline.1.atMs: timeline events must be in time order',
      'timeline.2.atMs: timeline events must be in time order',
      'timeline.3.atMs: timeline events must be in time order',
    ])
  })

  it('brands a variant id', () => {
    expect(VariantIdSchema.safeParse('sample-a').success).toBe(true)
    expect(VariantIdSchema.safeParse('').success).toBe(false)
  })
})

describe('ErrorBudgetScoreSchema', () => {
  const score = {
    sloTarget: 0.999,
    timeToDetectMs: 60_000,
    timeToMitigateMs: 900_000,
    budgetSpentPercent: 34.7,
    budgetRemainingMs: 1_692_000,
  }

  it('accepts a score, including one that overspent the budget', () => {
    expect(issuesOf(ErrorBudgetScoreSchema, score)).toEqual([])
    expect(
      issuesOf(ErrorBudgetScoreSchema, { ...score, budgetSpentPercent: 240, budgetRemainingMs: 0 })
    ).toEqual([])
  })

  it.each([
    ['a negative time to detect', { timeToDetectMs: -1 }],
    ['a negative time to mitigate', { timeToMitigateMs: -1 }],
    ['a negative spend', { budgetSpentPercent: -1 }],
    ['a negative remaining budget', { budgetRemainingMs: -1 }],
    ['an SLO target of 100%', { sloTarget: 1 }],
  ])('rejects %s', (_, change) => {
    expect(ErrorBudgetScoreSchema.safeParse({ ...score, ...change }).success).toBe(false)
  })
})

describe('AnswerKeySchema', () => {
  it('accepts a key with every kind of evidence and red herring', () => {
    const parsed = AnswerKeySchema.safeParse(key)

    expect(parsed.success && parsed.data).toEqual(key)
  })

  it.each([
    ['no sample mark', { sample: undefined }],
    ['an empty causal chain', { causalChain: [] }],
    ['no mitigation criteria', { mitigation: [] }],
    ['an empty rubric', { rubric: [] }],
    ['evidence of an unknown kind', { evidence: [{ kind: 'hunch', shows: 'A feeling.' }] }],
    ['a red herring of an unknown kind', { redHerrings: [{ kind: 'fish', why: 'It is red.' }] }],
    ['a symptom that is not a slug', { mitigation: [{ symptomId: 'No!', description: 'Up.' }] }],
  ])('rejects %s', (_, change) => {
    expect(AnswerKeySchema.safeParse({ ...key, ...change }).success).toBe(false)
  })

  it('recognizes the content of a key whatever its sample mark says', () => {
    const unmarked = { ...key, sample: undefined }

    expect(AnswerKeyContentSchema.safeParse(unmarked).success).toBe(true)
    expect(AnswerKeyContentSchema.safeParse({ ...key, sample: 'yes' }).success).toBe(true)
    expect(AnswerKeyContentSchema.safeParse(brief).success).toBe(false)
    expect(SampleMarkSchema.safeParse(key).success).toBe(true)
    expect(SampleMarkSchema.safeParse({ ...key, sample: false }).success).toBe(false)
    expect(SampleMarkSchema.safeParse(unmarked).success).toBe(false)
  })
})

describe('the line between what a learner is sent and the answer key', () => {
  const secretFields = ['causalChain', 'evidence', 'redHerrings', 'mitigation', 'rubric'] as const

  it('gives the learner brief no field for the fault, the pool or the key', () => {
    expectTypeOf<
      keyof LearnerScenarioBrief & (Exclude<keyof ScenarioPack, keyof typeof brief> | 'fault')
    >().toEqualTypeOf<never>()
    expectTypeOf<keyof LearnerScenarioBrief & keyof AnswerKey>().toEqualTypeOf<
      'exerciseId' | 'variantId'
    >()
    expect(issuesOf(LearnerScenarioBriefSchema, brief)).toEqual([])
  })

  const carried: readonly (readonly [string, Readonly<Record<string, unknown>>])[] = [
    ['the fault', { fault: variant.fault }],
    ['the variant pool', { variants: pack.variants }],
    ['the timeline', { timeline }],
    ['a noise flag', { noise: true }],
    ['an answer key', { answerKey: key }],
    ...secretFields.map((field) => [`the key's ${field}`, { [field]: key[field] }] as const),
  ]

  it.each(carried)('rejects a learner brief that carries %s', (_, extra) => {
    expect(LearnerScenarioBriefSchema.safeParse({ ...brief, ...extra }).success).toBe(false)
  })

  it('drops a noise flag from an alert', () => {
    const parsed = AlertSchema.safeParse({
      ...alert,
      source: 'scripted',
      status: 'firing',
      firedAt: 1_700_000_000_000,
      noise: true,
    })

    expect(parsed.success && 'noise' in parsed.data).toBe(false)
  })

  it('keeps the answer key out of the index the client imports', () => {
    expect(Object.keys(contract).filter((name) => /answer|key|rubric|herring/i.test(name))).toEqual(
      []
    )
  })

  it('has no schema in the index that lets an answer key through', () => {
    const schemas = Object.values(contract).filter((value) => value instanceof z.ZodType)
    const leaked = schemas.flatMap((schema) => {
      const parsed = schema.safeParse(key)
      return parsed.success ? secretFields.filter((field) => field in Object(parsed.data)) : []
    })

    expect(schemas.length).toBeGreaterThan(50)
    expect(leaked).toEqual([])
  })
})
