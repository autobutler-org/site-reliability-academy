import { z } from 'zod'

import { AlertIdSchema, ExerciseIdSchema, VariantIdSchema } from './ids'

const SlugSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)

const TextSchema = z.string().regex(/\S/, 'must not be blank')

export const CausalLinkSchema = z
  .object({
    cause: TextSchema,
    effect: TextSchema,
  })
  .readonly()
export type CausalLink = z.infer<typeof CausalLinkSchema>

export const EvidenceSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('query'),
      query: TextSchema,
      shows: TextSchema,
    })
    .readonly(),
  z
    .object({
      kind: z.literal('observation'),
      where: TextSchema,
      shows: TextSchema,
    })
    .readonly(),
])
export type Evidence = z.infer<typeof EvidenceSchema>

export const RedHerringSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('noise_alert'),
      alertId: AlertIdSchema,
      why: TextSchema,
    })
    .readonly(),
  z
    .object({
      kind: z.literal('distraction'),
      description: TextSchema,
      why: TextSchema,
    })
    .readonly(),
])
export type RedHerring = z.infer<typeof RedHerringSchema>

export const MitigationCriterionSchema = z
  .object({
    symptomId: SlugSchema,
    description: TextSchema,
  })
  .readonly()
export type MitigationCriterion = z.infer<typeof MitigationCriterionSchema>

export const RubricItemSchema = z
  .object({
    id: SlugSchema,
    description: TextSchema,
  })
  .readonly()
export type RubricItem = z.infer<typeof RubricItemSchema>

const answerKeyContent = {
  exerciseId: ExerciseIdSchema,
  variantId: VariantIdSchema,
  causalChain: z.array(CausalLinkSchema).min(1).readonly(),
  evidence: z.array(EvidenceSchema).readonly(),
  redHerrings: z.array(RedHerringSchema).readonly(),
  mitigation: z.array(MitigationCriterionSchema).min(1).readonly(),
  rubric: z.array(RubricItemSchema).min(1).readonly(),
}

export const AnswerKeyContentSchema = z.object(answerKeyContent).readonly()

export const SampleMarkSchema = z.object({ sample: z.literal(true) }).readonly()

export const AnswerKeySchema = z
  .object({
    ...answerKeyContent,
    sample: z.boolean(),
  })
  .readonly()
export type AnswerKey = z.infer<typeof AnswerKeySchema>
