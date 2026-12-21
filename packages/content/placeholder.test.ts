import { describe, expect, it } from 'vitest'

import { contentPlaceholder } from './placeholder'

describe('the content package', () => {
  it('is importable by its workspace name', () => {
    expect(contentPlaceholder()).toBe('@sra/content')
  })
})
