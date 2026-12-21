import { z } from 'zod'

export const UnauthorizedErrorSchema = z
  .object({ code: z.literal('unauthorized'), message: z.string() })
  .readonly()

export const ForbiddenErrorSchema = z
  .object({ code: z.literal('forbidden'), message: z.string() })
  .readonly()

export const NotFoundErrorSchema = z
  .object({ code: z.literal('not_found'), message: z.string() })
  .readonly()

export const BadRequestErrorSchema = z
  .object({ code: z.literal('bad_request'), message: z.string() })
  .readonly()

export const ConflictErrorSchema = z
  .object({ code: z.literal('conflict'), message: z.string() })
  .readonly()

export const RestartLimitReachedErrorSchema = z
  .object({
    code: z.literal('restart_limit_reached'),
    message: z.string(),
    restartLimit: z.int().nonnegative(),
  })
  .readonly()

export const ServerErrorSchema = z
  .object({ code: z.literal('server_error'), message: z.string() })
  .readonly()

export const WireErrorSchema = z.discriminatedUnion('code', [
  UnauthorizedErrorSchema,
  ForbiddenErrorSchema,
  NotFoundErrorSchema,
  BadRequestErrorSchema,
  ConflictErrorSchema,
  RestartLimitReachedErrorSchema,
  ServerErrorSchema,
])
export type WireError = z.infer<typeof WireErrorSchema>

export const NetworkErrorSchema = z
  .object({ code: z.literal('network'), message: z.string() })
  .readonly()

export const InvalidResponseErrorSchema = z
  .object({
    code: z.literal('invalid_response'),
    status: z.int().nonnegative(),
    message: z.string(),
  })
  .readonly()

export const ApiErrorSchema = z.discriminatedUnion('code', [
  UnauthorizedErrorSchema,
  ForbiddenErrorSchema,
  NotFoundErrorSchema,
  BadRequestErrorSchema,
  ConflictErrorSchema,
  RestartLimitReachedErrorSchema,
  ServerErrorSchema,
  NetworkErrorSchema,
  InvalidResponseErrorSchema,
])
export type ApiError = z.infer<typeof ApiErrorSchema>
