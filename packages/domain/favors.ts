import {
  FavorOutcomeSchema,
  FavorRecordSchema,
  type FavorOutcome,
  type FavorRecord,
} from './contract/favor'
import { FavorIdSchema, type FavorId } from './contract/ids'
import { parseWith } from './parse'

export {
  FavorIdSchema,
  FavorOutcomeSchema,
  FavorRecordSchema,
  type FavorId,
  type FavorOutcome,
  type FavorRecord,
}

export const parseFavorId = parseWith(FavorIdSchema)
export const parseFavorRecord = parseWith(FavorRecordSchema)
