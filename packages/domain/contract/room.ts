import { z } from 'zod'

import { MessageIdSchema, StakeholderIdSchema } from './ids'

export const StakeholderSenderSchema = z
  .object({
    kind: z.literal('stakeholder'),
    id: StakeholderIdSchema,
    name: z.string().min(1),
    role: z.string().min(1),
  })
  .readonly()

export const LearnerSenderSchema = z.object({ kind: z.literal('learner') }).readonly()

export const SystemSenderSchema = z.object({ kind: z.literal('system') }).readonly()

export const SenderSchema = z.discriminatedUnion('kind', [
  StakeholderSenderSchema,
  LearnerSenderSchema,
  SystemSenderSchema,
])
export type Sender = z.infer<typeof SenderSchema>

export const StatusPageStatusSchema = z.enum([
  'investigating',
  'identified',
  'monitoring',
  'resolved',
])
export type StatusPageStatus = z.infer<typeof StatusPageStatusSchema>

export const StatusPageUpdateSchema = z
  .object({
    status: StatusPageStatusSchema,
  })
  .readonly()
export type StatusPageUpdate = z.infer<typeof StatusPageUpdateSchema>

export const MessageSchema = z
  .object({
    id: MessageIdSchema,
    at: z.number(),
    sender: SenderSchema,
    body: z.string(),
    statusUpdate: StatusPageUpdateSchema.optional(),
  })
  .readonly()
export type Message = z.infer<typeof MessageSchema>

export const PostRoomMessageRequestSchema = z
  .object({
    body: z.string().trim().min(1),
    statusUpdate: StatusPageUpdateSchema.optional(),
  })
  .readonly()
export type PostRoomMessageRequest = z.infer<typeof PostRoomMessageRequestSchema>
