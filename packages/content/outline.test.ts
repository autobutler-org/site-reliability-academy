import { describe, expect, it } from 'vitest'

import { loadOutline } from './outline'
import { formatFileError } from './parse'

describe('the course outline', () => {
  it('loads and validates', () => {
    const outline = loadOutline()

    expect(outline.kind === 'err' ? outline.error.map(formatFileError) : []).toEqual([])
  })

  it('holds every act and module of the course design', () => {
    const outline = loadOutline()

    expect(
      outline.kind === 'ok' && outline.value.acts.map((act) => [act.title, act.modules.length])
    ).toEqual([
      ['Foundations', 8],
      ['On call', 9],
      ['Change', 10],
      ['Seeing', 9],
      ['Resilience', 13],
      ['AI', 7],
      ['The loop', 2],
    ])
  })
})
