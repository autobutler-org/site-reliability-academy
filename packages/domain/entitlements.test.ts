import { describe, expect, it } from 'vitest'

import { integers, strings } from './__fixtures__/samples'
import { canAccess, isActive, parseEntitlement, type Entitlement } from './entitlements'

const officeHours: Entitlement = { capability: 'office_hours', grantedAt: 1_000, expiresAt: 2_000 }
const gradedFinals: Entitlement = { capability: 'graded_finals', grantedAt: 1_500 }

describe('parseEntitlement', () => {
  it('parses an entitlement with and without an expiry and rejects a malformed one', () => {
    expect(parseEntitlement(officeHours)).toEqual({ kind: 'ok', value: officeHours })
    expect(parseEntitlement(gradedFinals)).toEqual({ kind: 'ok', value: gradedFinals })
    expect(parseEntitlement({ capability: '', grantedAt: 1 }).kind).toBe('err')
    expect(parseEntitlement({ capability: 'office_hours' }).kind).toBe('err')
  })
})

describe('isActive', () => {
  it('holds from grantedAt up to, and not at, expiresAt', () => {
    expect(isActive(officeHours, 999)).toBe(false)
    expect(isActive(officeHours, 1_000)).toBe(true)
    expect(isActive(officeHours, 1_999)).toBe(true)
    expect(isActive(officeHours, 2_000)).toBe(false)
  })

  it('never lapses without an expiresAt', () => {
    expect(isActive(gradedFinals, 1_499)).toBe(false)
    expect(isActive(gradedFinals, Number.MAX_SAFE_INTEGER)).toBe(true)
  })
})

describe('canAccess', () => {
  it('grants nothing from no entitlements', () => {
    expect(canAccess([], 'office_hours', 1_500)).toBe(false)
  })

  it('grants only the capability an active entitlement names', () => {
    const held = [officeHours, gradedFinals]
    expect(canAccess(held, 'office_hours', 1_500)).toBe(true)
    expect(canAccess(held, 'graded_finals', 1_500)).toBe(true)
    expect(canAccess(held, 'office_hours', 2_000)).toBe(false)
    expect(canAccess(held, 'graded_finals', 2_000)).toBe(true)
    expect(canAccess(held, 'certificate', 1_500)).toBe(false)
  })

  it('grants when any one of several entitlements to a capability is active', () => {
    const renewed = [officeHours, { ...officeHours, grantedAt: 2_000, expiresAt: 3_000 }]
    expect(canAccess(renewed, 'office_hours', 2_500)).toBe(true)
    expect(canAccess(renewed, 'office_hours', 3_000)).toBe(false)
  })

  it('agrees with isActive on every generated entitlement and time', () => {
    const capabilities = strings(61)
    integers(62).forEach((n, index) => {
      const capability = capabilities[index] ?? 'office_hours'
      const entitlement: Entitlement =
        index % 2 === 0
          ? { capability, grantedAt: n }
          : { capability, grantedAt: n, expiresAt: n + (index % 7) * 100 }
      const now = n + (index % 5) * 100 - 100
      expect(canAccess([entitlement], capability, now)).toBe(isActive(entitlement, now))
      expect(canAccess([entitlement], `${capability}x`, now)).toBe(false)
    })
  })
})
