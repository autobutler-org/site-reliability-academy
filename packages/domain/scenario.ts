import { z } from 'zod'

import {
  AnswerKeyContentSchema,
  AnswerKeySchema,
  SampleMarkSchema,
  type AnswerKey,
} from './contract/answerKey'
import { VariantIdSchema, type VariantId } from './contract/ids'
import {
  ErrorBudgetScoreSchema,
  LearnerScenarioBriefSchema,
  RunsInSchema,
  ScenarioPackSchema,
  TelemetryModeSchema,
  type ErrorBudgetScore,
  type LearnerScenarioBrief,
  type RunsIn,
  type RuntimeRequirements,
  type ScenarioPack,
  type ScenarioVariant,
  type Slo,
  type TelemetryMode,
  type TimelineEvent,
} from './contract/scenario'
import { parseWith } from './parse'
import { err, ok, type Result } from './result'

export {
  AnswerKeySchema,
  ErrorBudgetScoreSchema,
  LearnerScenarioBriefSchema,
  RunsInSchema,
  ScenarioPackSchema,
  TelemetryModeSchema,
  VariantIdSchema,
  type AnswerKey,
  type ErrorBudgetScore,
  type LearnerScenarioBrief,
  type RunsIn,
  type RuntimeRequirements,
  type ScenarioPack,
  type ScenarioVariant,
  type Slo,
  type TelemetryMode,
  type TimelineEvent,
  type VariantId,
}

export const parseVariantId = parseWith(VariantIdSchema)
export const parseScenarioPack = parseWith(ScenarioPackSchema)
export const parseLearnerScenarioBrief = parseWith(LearnerScenarioBriefSchema)
export const parseErrorBudgetScore = parseWith(ErrorBudgetScoreSchema)
export const parseAnswerKey = parseWith(AnswerKeySchema)

export type UnknownVariant = {
  readonly kind: 'unknown_variant'
  readonly variantId: VariantId
}

export const learnerBrief = (
  pack: ScenarioPack,
  variantId: VariantId
): Result<LearnerScenarioBrief, UnknownVariant> =>
  pack.variants.some(({ id }) => id === variantId)
    ? ok({
        exerciseId: pack.exerciseId,
        variantId,
        runsIn: pack.runsIn,
        runtime: pack.runtime,
        slo: pack.slo,
      })
    : err({ kind: 'unknown_variant', variantId })

export type FoundAnswerKey = {
  readonly path: readonly PropertyKey[]
  readonly sample: boolean
}

const ListSchema = z.array(z.unknown())
const RecordSchema = z.record(z.string(), z.unknown())

const children = (raw: unknown): readonly (readonly [PropertyKey, unknown])[] => {
  const list = ListSchema.safeParse(raw)
  const record = RecordSchema.safeParse(raw)
  return list.success
    ? list.data.map((value, index) => [index, value] as const)
    : record.success
      ? Object.entries(record.data)
      : []
}

export const answerKeysIn = (
  raw: unknown,
  path: readonly PropertyKey[] = []
): readonly FoundAnswerKey[] => [
  ...(AnswerKeyContentSchema.safeParse(raw).success
    ? [{ path, sample: SampleMarkSchema.safeParse(raw).success }]
    : []),
  ...children(raw).flatMap(([key, value]) => answerKeysIn(value, [...path, key])),
]
