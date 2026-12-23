import { pipe } from '@sra/domain/fn'
import { parseWith, type ParseIssue } from '@sra/domain/parse'
import { hash01 } from '@sra/domain/random'
import { err, flatMap, mapErr, ok, type Result } from '@sra/domain/result'

import type { ContentError, ContentFile, ContentFileError } from '../parse'
import { HumorBankSchema, type HumorBank, type HumorEntry, type HumorMoment } from '../schema'
import bank from './bank.json'

type Path = readonly PropertyKey[]

const fieldOf = (path: Path): string => (path.length === 0 ? '(root)' : path.map(String).join('.'))

const fromIssue = (issue: ParseIssue): ContentError => ({
  field: fieldOf(issue.path),
  message: issue.message,
})

const duplicateEntryIds = (entries: readonly HumorEntry[]): readonly ContentError[] =>
  entries.flatMap((entry, index) =>
    entries.slice(0, index).some((earlier) => earlier.id === entry.id)
      ? [
          {
            field: fieldOf(['entries', index, 'id']),
            message: `duplicate humor entry id "${entry.id}"`,
          },
        ]
      : []
  )

export const parseHumorBank = (raw: unknown): Result<HumorBank, readonly ContentError[]> =>
  pipe(
    parseWith(HumorBankSchema)(raw),
    mapErr((issues) => issues.map(fromIssue)),
    flatMap((parsed): Result<HumorBank, readonly ContentError[]> => {
      const duplicates = duplicateEntryIds(parsed.entries)
      return duplicates.length === 0 ? ok(parsed) : err(duplicates)
    })
  )

export const parseHumorBankFile = ({
  file,
  raw,
}: ContentFile): Result<HumorBank, readonly ContentFileError[]> =>
  pipe(
    parseHumorBank(raw),
    mapErr((errors) => errors.map((error) => ({ file, ...error })))
  )

export const humorBankFile: ContentFile = {
  file: 'packages/content/jokes/bank.json',
  raw: bank,
}

export const loadHumorBank = (): Result<HumorBank, readonly ContentFileError[]> =>
  parseHumorBankFile(humorBankFile)

export const selectClosingHumor = (
  humorBank: HumorBank,
  key: string,
  moment?: HumorMoment
): HumorEntry | null => {
  const pool =
    moment === undefined
      ? humorBank.entries
      : humorBank.entries.filter((entry) => entry.moment === moment)
  const [first, ...rest] = pool
  if (first === undefined) return null
  const index = Math.floor(hash01(key) * pool.length)
  return rest[index - 1] ?? first
}
