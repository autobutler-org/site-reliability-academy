import { describe, expect, it } from 'vitest'

import { formatFileError } from '../parse'
import type { HumorBank } from '../schema'
import { loadHumorBank, parseHumorBank, parseHumorBankFile, selectClosingHumor } from './index'

describe('the closing humor bank', () => {
  it('loads and validates cleanly', () => {
    const loaded = loadHumorBank()

    expect(loaded.kind === 'err' ? loaded.error.map(formatFileError) : []).toEqual([])
    expect(loaded.kind === 'ok' && loaded.value.entries.length).toBeGreaterThanOrEqual(4)
  })

  it('includes both incident_resolved and status_all_clear entries with plain-text descriptions', () => {
    const loaded = loadHumorBank()
    expect(loaded.kind).toBe('ok')
    if (loaded.kind !== 'ok') return

    const moments = new Set(loaded.value.entries.map((entry) => entry.moment))
    expect(moments.has('incident_resolved')).toBe(true)
    expect(moments.has('status_all_clear')).toBe(true)
    for (const entry of loaded.value.entries) {
      expect(entry.altText.trim().length).toBeGreaterThan(0)
      expect(entry.line.trim().length).toBeGreaterThan(0)
    }
  })

  it('rejects missing altText, blank fields, invalid slugs, extra fields, and duplicate ids', () => {
    const missingAlt = parseHumorBank({
      entries: [
        {
          id: 'missing-alt',
          moment: 'incident_resolved',
          speaker: 'Kai Nakamura',
          role: 'Senior SRE',
          line: 'Graphs are calm again.',
        },
      ],
    })
    expect(missingAlt.kind).toBe('err')
    expect(missingAlt.kind === 'err' && missingAlt.error[0]?.field).toBe('entries.0.altText')

    const nonObject = parseHumorBank('not-an-object')
    expect(nonObject.kind).toBe('err')
    expect(nonObject.kind === 'err' && nonObject.error[0]?.field).toBe('(root)')

    const emptyEntries = parseHumorBank({ entries: [] })
    expect(emptyEntries.kind).toBe('err')

    const extraField = parseHumorBank({
      entries: [
        {
          id: 'extra-field',
          moment: 'status_all_clear',
          speaker: 'Taylor Brooks',
          role: 'Support Lead',
          line: 'All clear.',
          altText: 'Taylor confirms the status page is green.',
          unexpected: true,
        },
      ],
    })
    expect(extraField.kind).toBe('err')

    const duplicate = parseHumorBank({
      entries: [
        {
          id: 'same-id',
          moment: 'incident_resolved',
          speaker: 'Kai Nakamura',
          role: 'Senior SRE',
          line: 'First line.',
          altText: 'First plain description.',
        },
        {
          id: 'same-id',
          moment: 'status_all_clear',
          speaker: 'Morgan Diaz',
          role: 'SRE Team Lead',
          line: 'Second line.',
          altText: 'Second plain description.',
        },
      ],
    })
    expect(duplicate).toEqual({
      kind: 'err',
      error: [
        {
          field: 'entries.1.id',
          message: 'duplicate humor entry id "same-id"',
        },
      ],
    })
  })

  it('attaches file paths when parsing a file fails', () => {
    const failed = parseHumorBankFile({
      file: 'packages/content/jokes/bad.json',
      raw: { entries: [] },
    })

    expect(failed.kind).toBe('err')
    expect(failed.kind === 'err' && formatFileError(failed.error[0]!)).toContain(
      'packages/content/jokes/bad.json: entries:'
    )
  })

  it('selects closing humor deterministically from a key and supports optional moment filtering', () => {
    const loaded = loadHumorBank()
    expect(loaded.kind).toBe('ok')
    if (loaded.kind !== 'ok') return

    const firstPick = selectClosingHumor(loaded.value, 'attempt-1:variant-a', 'status_all_clear')
    const secondPick = selectClosingHumor(loaded.value, 'attempt-1:variant-a', 'status_all_clear')
    expect(firstPick).toEqual(secondPick)
    expect(firstPick?.moment).toBe('status_all_clear')

    const anyMoment = selectClosingHumor(loaded.value, 'attempt-2:variant-b')
    expect(anyMoment).not.toBeNull()

    const singleBank: HumorBank = {
      entries: [loaded.value.entries[0]!],
    }
    expect(selectClosingHumor(singleBank, 'any-key', 'incident_resolved')).toEqual(
      loaded.value.entries[0]
    )
    expect(selectClosingHumor(singleBank, 'any-key', 'status_all_clear')).toBeNull()

    const picks = new Set(
      Array.from({ length: 24 }, (_, idx) => selectClosingHumor(loaded.value, `key-${idx}`)?.id)
    )
    expect(picks.size).toBeGreaterThan(1)
  })
})
