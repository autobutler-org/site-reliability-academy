import { z } from 'zod'

import { AlertAnnotationsSchema, AlertLabelsSchema, AlertSeveritySchema } from './alert'
import { AlertIdSchema, ExerciseIdSchema, SeedSchema, VariantIdSchema } from './ids'
import { StakeholderSenderSchema } from './room'

const SlugSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)

const TextSchema = z.string().regex(/\S/, 'must not be blank')

const OffsetMsSchema = z.int().nonnegative()

export const RunsInSchema = z.enum(['browser', 'cluster', 'both'])
export type RunsIn = z.infer<typeof RunsInSchema>

export const TelemetryModeSchema = z.enum(['none', 'simulated', 'live'])
export type TelemetryMode = z.infer<typeof TelemetryModeSchema>

export const RuntimeRequirementsSchema = z
  .object({
    memoryBudgetMb: z.int().positive(),
    telemetry: TelemetryModeSchema,
  })
  .readonly()
export type RuntimeRequirements = z.infer<typeof RuntimeRequirementsSchema>

export const SloSchema = z
  .object({
    target: z.number().gt(0).lt(1),
    windowMs: z.int().positive(),
  })
  .readonly()
export type Slo = z.infer<typeof SloSchema>

export const FaultSchema = z
  .object({
    kind: SlugSchema,
    target: z.string().min(1),
    parameters: z.record(z.string(), z.string()).readonly(),
  })
  .readonly()
export type Fault = z.infer<typeof FaultSchema>

export const ScenarioVariantSchema = z
  .object({
    id: VariantIdSchema,
    sample: z.boolean(),
    seed: SeedSchema,
    fault: FaultSchema,
  })
  .readonly()
export type ScenarioVariant = z.infer<typeof ScenarioVariantSchema>

export const ScriptedAlertSchema = z
  .object({
    id: AlertIdSchema,
    name: z.string().min(1),
    labels: AlertLabelsSchema,
    annotations: AlertAnnotationsSchema,
    severity: AlertSeveritySchema,
  })
  .readonly()
export type ScriptedAlert = z.infer<typeof ScriptedAlertSchema>

export const ScriptedAlertEventSchema = z
  .object({
    kind: z.literal('alert'),
    atMs: OffsetMsSchema,
    alert: ScriptedAlertSchema,
  })
  .readonly()

export const StakeholderMessageEventSchema = z
  .object({
    kind: z.literal('stakeholder_message'),
    atMs: OffsetMsSchema,
    sender: StakeholderSenderSchema,
    body: TextSchema,
  })
  .readonly()

export const CoworkerActionEventSchema = z
  .object({
    kind: z.literal('coworker_action'),
    atMs: OffsetMsSchema,
    coworker: StakeholderSenderSchema,
    action: SlugSchema,
    description: TextSchema,
  })
  .readonly()

export const TrafficEventSchema = z
  .object({
    kind: z.literal('traffic'),
    atMs: OffsetMsSchema,
    multiplier: z.number().positive(),
  })
  .readonly()

export const VendorStatusSchema = z.enum(['degraded', 'down', 'recovered'])
export type VendorStatus = z.infer<typeof VendorStatusSchema>

export const VendorEventSchema = z
  .object({
    kind: z.literal('vendor'),
    atMs: OffsetMsSchema,
    vendor: z.string().min(1),
    status: VendorStatusSchema,
  })
  .readonly()

export const TimelineEventSchema = z.discriminatedUnion('kind', [
  ScriptedAlertEventSchema,
  StakeholderMessageEventSchema,
  CoworkerActionEventSchema,
  TrafficEventSchema,
  VendorEventSchema,
])
export type TimelineEvent = z.infer<typeof TimelineEventSchema>

export const HintSchema = z
  .object({
    id: SlugSchema,
    text: TextSchema,
  })
  .readonly()
export type Hint = z.infer<typeof HintSchema>

const repeated = (ids: readonly string[]): readonly number[] =>
  ids.flatMap((id, index) => (ids.indexOf(id) === index ? [] : [index]))

export const ScenarioPackSchema = z
  .object({
    exerciseId: ExerciseIdSchema,
    runsIn: RunsInSchema,
    runtime: RuntimeRequirementsSchema,
    slo: SloSchema,
    variants: z.array(ScenarioVariantSchema).min(1).readonly(),
    timeline: z.array(TimelineEventSchema).readonly(),
    hintLadder: z.array(HintSchema).readonly(),
  })
  .check((ctx) => {
    const { variants, timeline, hintLadder } = ctx.value
    repeated(variants.map(({ id }) => id)).forEach((index) => {
      ctx.issues.push({
        code: 'custom',
        message: 'duplicate variant id',
        path: ['variants', index, 'id'],
        input: ctx.value,
      })
    })
    repeated(hintLadder.map(({ id }) => id)).forEach((index) => {
      ctx.issues.push({
        code: 'custom',
        message: 'duplicate hint id',
        path: ['hintLadder', index, 'id'],
        input: ctx.value,
      })
    })
    timeline.forEach((event, index) => {
      if (event.atMs < (timeline[index - 1]?.atMs ?? 0)) {
        ctx.issues.push({
          code: 'custom',
          message: 'timeline events must be in time order',
          path: ['timeline', index, 'atMs'],
          input: ctx.value,
        })
      }
    })
  })
  .readonly()
export type ScenarioPack = z.infer<typeof ScenarioPackSchema>

export const LearnerScenarioBriefSchema = z
  .strictObject({
    exerciseId: ExerciseIdSchema,
    variantId: VariantIdSchema,
    runsIn: RunsInSchema,
    runtime: RuntimeRequirementsSchema,
    slo: SloSchema,
  })
  .readonly()
export type LearnerScenarioBrief = z.infer<typeof LearnerScenarioBriefSchema>

export const ErrorBudgetScoreSchema = z
  .object({
    sloTarget: z.number().gt(0).lt(1),
    timeToDetectMs: z.int().nonnegative(),
    timeToMitigateMs: z.int().nonnegative(),
    budgetSpentPercent: z.number().nonnegative(),
    budgetRemainingMs: z.number().nonnegative(),
  })
  .readonly()
export type ErrorBudgetScore = z.infer<typeof ErrorBudgetScoreSchema>
