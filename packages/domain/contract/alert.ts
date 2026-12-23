import { z } from 'zod'

import { AlertIdSchema } from './ids'

export const AlertSeveritySchema = z.enum(['info', 'warning', 'critical'])
export type AlertSeverity = z.infer<typeof AlertSeveritySchema>

export const AlertStatusSchema = z.enum(['firing', 'acknowledged', 'silenced', 'resolved'])
export type AlertStatus = z.infer<typeof AlertStatusSchema>

export const AlertSourceSchema = z.enum(['scripted', 'alertmanager'])
export type AlertSource = z.infer<typeof AlertSourceSchema>

export const AlertLabelsSchema = z.record(z.string(), z.string()).readonly()
export type AlertLabels = z.infer<typeof AlertLabelsSchema>

export const AlertAnnotationsSchema = z
  .object({
    summary: z.string(),
    description: z.string(),
  })
  .readonly()
export type AlertAnnotations = z.infer<typeof AlertAnnotationsSchema>

const alertFields = {
  id: AlertIdSchema,
  name: z.string().min(1),
  labels: AlertLabelsSchema,
  annotations: AlertAnnotationsSchema,
  severity: AlertSeveritySchema,
  source: AlertSourceSchema,
  firedAt: z.number(),
}

export const FiringAlertSchema = z
  .object({
    ...alertFields,
    status: z.literal('firing'),
  })
  .readonly()

export const AcknowledgedAlertSchema = z
  .object({
    ...alertFields,
    status: z.literal('acknowledged'),
    acknowledgedAt: z.number(),
  })
  .readonly()

export const SilencedAlertSchema = z
  .object({
    ...alertFields,
    status: z.literal('silenced'),
    silencedUntil: z.number(),
    acknowledgedAt: z.number().optional(),
  })
  .readonly()

export const ResolvedAlertSchema = z
  .object({
    ...alertFields,
    status: z.literal('resolved'),
    resolvedAt: z.number(),
    acknowledgedAt: z.number().optional(),
  })
  .readonly()

export const AlertSchema = z.discriminatedUnion('status', [
  FiringAlertSchema,
  AcknowledgedAlertSchema,
  SilencedAlertSchema,
  ResolvedAlertSchema,
])
export type Alert = z.infer<typeof AlertSchema>

export const AlertListResponseSchema = z
  .object({
    alerts: z.array(AlertSchema).readonly(),
  })
  .readonly()
export type AlertListResponse = z.infer<typeof AlertListResponseSchema>

export const SilenceAlertRequestSchema = z
  .object({
    durationMs: z.int().positive(),
    reason: z.string().trim().min(1),
  })
  .readonly()
export type SilenceAlertRequest = z.infer<typeof SilenceAlertRequestSchema>

export const AlertmanagerStatusSchema = z.enum(['firing', 'resolved'])
export type AlertmanagerStatus = z.infer<typeof AlertmanagerStatusSchema>

export const AlertmanagerAlertSchema = z
  .object({
    status: AlertmanagerStatusSchema,
    labels: AlertLabelsSchema,
    annotations: AlertLabelsSchema,
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    fingerprint: AlertIdSchema,
  })
  .readonly()
export type AlertmanagerAlert = z.infer<typeof AlertmanagerAlertSchema>

export const IngestAlertmanagerRequestSchema = z
  .object({
    version: z.literal('4'),
    status: AlertmanagerStatusSchema,
    alerts: z.array(AlertmanagerAlertSchema).readonly(),
  })
  .readonly()
export type IngestAlertmanagerRequest = z.infer<typeof IngestAlertmanagerRequestSchema>

export const IngestAlertmanagerResponseSchema = z
  .object({
    accepted: z.int().nonnegative(),
  })
  .readonly()
export type IngestAlertmanagerResponse = z.infer<typeof IngestAlertmanagerResponseSchema>
