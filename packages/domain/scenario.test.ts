import { describe, expect, expectTypeOf, it } from 'vitest'

import { sampleActFinal, sampleModuleOutage, sampleScenarios } from './__fixtures__/sampleScenarios'
import type { RunsIn as CourseRunsIn } from './course'
import {
  answerKeysIn,
  AnswerKeySchema,
  ErrorBudgetScoreSchema,
  learnerBrief,
  LearnerScenarioBriefSchema,
  parseAnswerKey,
  parseErrorBudgetScore,
  parseLearnerScenarioBrief,
  parseScenarioPack,
  parseVariantId,
  RunsInSchema,
  ScenarioPackSchema,
  TelemetryModeSchema,
  VariantIdSchema,
  type RunsIn,
  type VariantId,
} from './scenario'

const variantId = (raw: string): VariantId => {
  const parsed = parseVariantId(raw)
  expect(parsed.kind).toBe('ok')
  return parsed.kind === 'ok' ? parsed.value : variantId('fallback')
}

describe('the scenario schemas', () => {
  it('are exported for the packages built on the domain', () => {
    expect(ScenarioPackSchema.safeParse(sampleModuleOutage.rawPack).success).toBe(true)
    expect(AnswerKeySchema.safeParse(sampleModuleOutage.rawKey).success).toBe(true)
    expect(LearnerScenarioBriefSchema.safeParse(sampleModuleOutage.rawKey).success).toBe(false)
    expect(ErrorBudgetScoreSchema.safeParse(sampleModuleOutage.rawKey).success).toBe(false)
    expect(RunsInSchema.options).toEqual(['browser', 'cluster', 'both'])
    expect(TelemetryModeSchema.options).toEqual(['none', 'simulated', 'live'])
    expect(VariantIdSchema.safeParse('sample-a').success).toBe(true)
  })

  it('name where an exercise runs the way the course does', () => {
    expectTypeOf<RunsIn>().toEqualTypeOf<CourseRunsIn>()
  })
})

describe('the parsers', () => {
  it('return the value for valid data', () => {
    expect(parseScenarioPack(sampleActFinal.rawPack)).toEqual({
      kind: 'ok',
      value: sampleActFinal.pack,
    })
    expect(parseAnswerKey(sampleActFinal.rawKey)).toEqual({ kind: 'ok', value: sampleActFinal.key })
    expect(
      parseErrorBudgetScore({
        sloTarget: 0.995,
        timeToDetectMs: 120_000,
        timeToMitigateMs: 600_000,
        budgetSpentPercent: 19.8,
        budgetRemainingMs: 2_424_000,
      }).kind
    ).toBe('ok')
  })

  it('return the issues for data that does not match', () => {
    expect(parseScenarioPack(sampleActFinal.rawKey).kind).toBe('err')
    expect(parseAnswerKey(sampleActFinal.rawPack).kind).toBe('err')
    expect(parseLearnerScenarioBrief(sampleActFinal.rawPack).kind).toBe('err')
    expect(parseErrorBudgetScore({}).kind).toBe('err')
    expect(parseVariantId('').kind).toBe('err')
  })
})

describe('the sample scenarios', () => {
  it('cover an outage in the browser and an act final on a cluster', () => {
    expect(sampleScenarios.map(({ pack }) => [pack.exerciseId, pack.runsIn])).toEqual([
      ['sample-module-outage', 'browser'],
      ['sample-act-final', 'cluster'],
    ])
  })

  it.each(sampleScenarios)('$file is marked as a sample, and so is its key', ({ pack, key }) => {
    expect(pack.variants.map(({ sample }) => sample)).toEqual(pack.variants.map(() => true))
    expect(key.sample).toBe(true)
  })

  it.each(sampleScenarios)('$keyFile answers a variant of its pack', ({ pack, key }) => {
    const scripted = pack.timeline.flatMap((event) =>
      event.kind === 'alert' ? [event.alert.id] : []
    )
    const noise = key.redHerrings.flatMap((herring) =>
      herring.kind === 'noise_alert' ? [herring.alertId] : []
    )

    expect(key.exerciseId).toBe(pack.exerciseId)
    expect(pack.variants.map(({ id }) => id)).toContain(key.variantId)
    expect(noise.length).toBeGreaterThan(0)
    expect(scripted).toEqual(expect.arrayContaining([...noise]))
  })
})

describe('learnerBrief', () => {
  it.each(sampleScenarios)('projects $file to what the learner may see', ({ pack, key }) => {
    const brief = learnerBrief(pack, key.variantId)

    expect(brief).toEqual({
      kind: 'ok',
      value: {
        exerciseId: pack.exerciseId,
        variantId: key.variantId,
        runsIn: pack.runsIn,
        runtime: pack.runtime,
        slo: pack.slo,
      },
    })
    expect(brief.kind === 'ok' && parseLearnerScenarioBrief(brief.value).kind).toBe('ok')
  })

  it.each(sampleScenarios)('says nothing of the fault or the key in $file', ({ pack, key }) => {
    const sent = JSON.stringify(learnerBrief(pack, key.variantId))
    const secrets = [
      ...pack.variants.flatMap(({ fault }) => [fault.kind, fault.target]),
      ...key.causalChain.map(({ cause }) => cause),
      ...key.rubric.map(({ id }) => id),
      '"fault"',
      '"sample"',
      '"seed"',
    ]

    expect(secrets.filter((secret) => sent.includes(secret))).toEqual([])
  })

  it('returns an error for a variant the pack does not hold', () => {
    const unknown = variantId('no-such-variant')

    expect(learnerBrief(sampleModuleOutage.pack, unknown)).toEqual({
      kind: 'err',
      error: { kind: 'unknown_variant', variantId: unknown },
    })
  })
})

describe('answerKeysIn', () => {
  const real = { ...sampleModuleOutage.key, sample: false }
  const unmarked = Object.fromEntries(
    Object.entries(sampleModuleOutage.key).filter(([name]) => name !== 'sample')
  )

  it('finds a key at the root and reads its sample mark', () => {
    expect(answerKeysIn(sampleModuleOutage.rawKey)).toEqual([{ path: [], sample: true }])
    expect(answerKeysIn(real)).toEqual([{ path: [], sample: false }])
    expect(answerKeysIn(unmarked)).toEqual([{ path: [], sample: false }])
    expect(answerKeysIn({ ...unmarked, sample: 'true' })).toEqual([{ path: [], sample: false }])
  })

  it('finds keys at any depth, in lists and in objects', () => {
    expect(
      answerKeysIn({
        version: 1,
        keys: [sampleActFinal.rawKey, real],
        byVariant: { a: { key: unmarked } },
      })
    ).toEqual([
      { path: ['keys', 0], sample: true },
      { path: ['keys', 1], sample: false },
      { path: ['byVariant', 'a', 'key'], sample: false },
    ])
  })

  it('finds nothing in data that holds no key', () => {
    expect(answerKeysIn(sampleModuleOutage.rawPack)).toEqual([])
    expect(answerKeysIn({ ...unmarked, causalChain: [] })).toEqual([])
    expect(
      [null, undefined, 7, 'causalChain', true, [], {}].flatMap((raw) => answerKeysIn(raw))
    ).toEqual([])
  })
})
