import type { z } from 'zod'

import { err, ok, type Result } from './result'

export type ParseIssue = z.core.$ZodIssue

export const parseWith =
  <S extends z.ZodType>(schema: S) =>
  (raw: unknown): Result<z.output<S>, readonly ParseIssue[]> => {
    const parsed = schema.safeParse(raw)
    return parsed.success ? ok(parsed.data) : err(parsed.error.issues)
  }
