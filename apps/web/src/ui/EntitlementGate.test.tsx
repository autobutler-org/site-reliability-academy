import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Entitlement } from '@sra/domain/entitlements'

import { axeViolations } from '../test/axe'
import { EntitlementGate } from './EntitlementGate'

const GRANTED_AT = 1_000
const EXPIRES_AT = 2_000
const officeHours: Entitlement = {
  capability: 'office_hours',
  grantedAt: GRANTED_AT,
  expiresAt: EXPIRES_AT,
}
const gradedFinals: Entitlement = { capability: 'graded_finals', grantedAt: GRANTED_AT }

function renderGate(entitlements: readonly Entitlement[], capability: string, now: number) {
  render(
    <EntitlementGate
      entitlements={entitlements}
      capability={capability}
      now={now}
      fallback={<p>Not included in your account</p>}
    >
      <a href="https://booking.example.test/office-hours">Book office hours</a>
    </EntitlementGate>
  )
}

const gatedLink = () => screen.queryByRole('link', { name: 'Book office hours' })
const fallback = () => screen.queryByText('Not included in your account')

describe('EntitlementGate', () => {
  it.each([
    ['at the moment it is granted', GRANTED_AT],
    ['in the last millisecond before it expires', EXPIRES_AT - 1],
  ])('shows the gated surface %s', (_when, now) => {
    renderGate([officeHours], 'office_hours', now)

    expect(gatedLink()).toBeInTheDocument()
    expect(fallback()).not.toBeInTheDocument()
  })

  it.each([
    ['the millisecond before it is granted', GRANTED_AT - 1],
    ['at the moment it expires', EXPIRES_AT],
    ['long after it expired', EXPIRES_AT + 1_000_000],
  ])('hides the gated surface and shows the fallback %s', (_when, now) => {
    renderGate([officeHours], 'office_hours', now)

    expect(gatedLink()).not.toBeInTheDocument()
    expect(fallback()).toBeInTheDocument()
  })

  it('keeps an entitlement with no expiry open', () => {
    renderGate([gradedFinals], 'graded_finals', Number.MAX_SAFE_INTEGER)

    expect(gatedLink()).toBeInTheDocument()
  })

  it('hides the surface from a learner who holds a different capability, or none', () => {
    renderGate([gradedFinals], 'office_hours', GRANTED_AT)
    expect(gatedLink()).not.toBeInTheDocument()

    renderGate([], 'office_hours', GRANTED_AT)
    expect(gatedLink()).not.toBeInTheDocument()
  })

  it('opens when a lapsed entitlement was renewed', () => {
    renderGate(
      [officeHours, { capability: 'office_hours', grantedAt: EXPIRES_AT }],
      'office_hours',
      EXPIRES_AT
    )

    expect(gatedLink()).toBeInTheDocument()
  })

  it('renders nothing when access is refused and no fallback is given', () => {
    const { container } = render(
      <EntitlementGate entitlements={[]} capability="office_hours" now={GRANTED_AT}>
        <p>Gated</p>
      </EntitlementGate>
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('passes axe on both sides of the gate', async () => {
    renderGate([officeHours], 'office_hours', GRANTED_AT)
    renderGate([officeHours], 'office_hours', EXPIRES_AT)

    expect(await axeViolations()).toEqual([])
  })
})
