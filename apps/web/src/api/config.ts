import type { Attempt, GradeRecord } from '@sra/domain/contract'
import { parseWith, type ParseIssue } from '@sra/domain/parse'
import { err, ok, type Result } from '@sra/domain/result'
import { z } from 'zod'

import type { ApiClient } from './client'
import { createHttpApiClient, SIGN_IN_PATH, type FetchLike } from './http'
import { createMemoryApiClient } from './memory'

export type ApiConfig =
  { readonly mode: 'memory' } | { readonly mode: 'http'; readonly baseUrl: string }

export type ApiConnection = {
  readonly client: ApiClient
  readonly signInUrl: string | undefined
}

export type ApiConnectionDeps = {
  readonly fetch: FetchLike
  readonly now: () => number
  readonly savedAttempts?: readonly Attempt[]
  readonly savedGradeRecords?: readonly GradeRecord[]
}

const LOCAL_HOSTS: readonly string[] = ['localhost', '127.0.0.1', '[::1]']

const baseUrlProblem = (value: string): string | undefined => {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname))
  )
    return 'must use https, or http on localhost'
  if (url.username !== '' || url.password !== '') return 'must not carry credentials'
  if (url.search !== '' || url.hash !== '') return 'must not carry a query or a fragment'
  return undefined
}

const ApiBaseUrlSchema = z.url({ protocol: /^https?$/ }).pipe(
  z
    .string()
    .superRefine((value, context) => {
      const problem = baseUrlProblem(value)
      if (problem !== undefined) context.addIssue({ code: 'custom', message: problem })
    })
    .transform((value) => value.replace(/\/+$/, ''))
)

const ApiEnvSchema = z.object({
  VITE_API_BASE_URL: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .pipe(ApiBaseUrlSchema.optional())
    .optional(),
})

export const parseApiConfig = (env: unknown): Result<ApiConfig, readonly ParseIssue[]> => {
  const parsed = parseWith(ApiEnvSchema)(env)
  if (parsed.kind === 'err') return err(parsed.error)
  const baseUrl = parsed.value.VITE_API_BASE_URL
  return ok(baseUrl === undefined ? { mode: 'memory' } : { mode: 'http', baseUrl })
}

export const createApiConnection = (config: ApiConfig, deps: ApiConnectionDeps): ApiConnection =>
  config.mode === 'http'
    ? {
        client: createHttpApiClient({ baseUrl: config.baseUrl, fetch: deps.fetch, now: deps.now }),
        signInUrl: `${config.baseUrl}${SIGN_IN_PATH}`,
      }
    : {
        client: createMemoryApiClient({
          now: deps.now,
          attempts: deps.savedAttempts,
          savedGradeRecords: deps.savedGradeRecords,
        }),
        signInUrl: undefined,
      }
