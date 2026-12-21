import { describe, expect, it } from 'vitest'

import { domainPlaceholder } from './placeholder'

describe('the domain package', () => {
  it('is importable by its workspace name', () => {
    expect(domainPlaceholder()).toBe('@sra/domain')
  })
})
