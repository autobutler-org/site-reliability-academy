import type { CapacityUnit, Dimension } from './types'

export interface UnitDefinition {
  readonly id: CapacityUnit
  readonly label: string
  readonly dimension: Dimension
  readonly toCanonical: number
}

export const UNIT_DEFINITIONS: Readonly<Record<CapacityUnit, UnitDefinition>> = {
  'req/s': { id: 'req/s', label: 'req/s', dimension: 'rate', toCanonical: 1 },
  'kreq/s': { id: 'kreq/s', label: 'kreq/s', dimension: 'rate', toCanonical: 1_000 },
  'Mreq/s': { id: 'Mreq/s', label: 'Mreq/s', dimension: 'rate', toCanonical: 1_000_000 },

  kbps: { id: 'kbps', label: 'kbps', dimension: 'bandwidth', toCanonical: 1_000 },
  Mbps: { id: 'Mbps', label: 'Mbps', dimension: 'bandwidth', toCanonical: 1_000_000 },
  Gbps: { id: 'Gbps', label: 'Gbps', dimension: 'bandwidth', toCanonical: 1_000_000_000 },
  Tbps: { id: 'Tbps', label: 'Tbps', dimension: 'bandwidth', toCanonical: 1_000_000_000_000 },
  'KB/s': { id: 'KB/s', label: 'KB/s', dimension: 'bandwidth', toCanonical: 8_000 },
  'MB/s': { id: 'MB/s', label: 'MB/s', dimension: 'bandwidth', toCanonical: 8_000_000 },
  'GB/s': { id: 'GB/s', label: 'GB/s', dimension: 'bandwidth', toCanonical: 8_000_000_000 },

  MB: { id: 'MB', label: 'MB', dimension: 'storage', toCanonical: 1_000_000 },
  GB: { id: 'GB', label: 'GB', dimension: 'storage', toCanonical: 1_000_000_000 },
  TB: { id: 'TB', label: 'TB', dimension: 'storage', toCanonical: 1_000_000_000_000 },
  PB: { id: 'PB', label: 'PB', dimension: 'storage', toCanonical: 1_000_000_000_000_000 },

  instances: { id: 'instances', label: 'instances', dimension: 'instances', toCanonical: 1 },
}

export const UNITS_BY_DIMENSION: Readonly<Record<Dimension, readonly CapacityUnit[]>> = {
  rate: ['req/s', 'kreq/s', 'Mreq/s'],
  bandwidth: ['kbps', 'Mbps', 'Gbps', 'Tbps', 'KB/s', 'MB/s', 'GB/s'],
  storage: ['MB', 'GB', 'TB', 'PB'],
  instances: ['instances'],
}

export function isUnitForDimension(unit: CapacityUnit, dimension: Dimension): boolean {
  return UNIT_DEFINITIONS[unit].dimension === dimension
}

export function toCanonicalValue(value: number, unit: CapacityUnit): number {
  return value * UNIT_DEFINITIONS[unit].toCanonical
}

export function fromCanonicalValue(canonicalValue: number, unit: CapacityUnit): number {
  return canonicalValue / UNIT_DEFINITIONS[unit].toCanonical
}

export function pickPreferredUnit(dimension: Dimension, canonicalValue: number): CapacityUnit {
  switch (dimension) {
    case 'rate':
      if (canonicalValue >= 1_000_000) return 'Mreq/s'
      return 'req/s'
    case 'bandwidth':
      if (canonicalValue >= 1_000_000_000_000) return 'Tbps'
      if (canonicalValue >= 1_000_000_000) return 'Gbps'
      if (canonicalValue >= 1_000_000) return 'Mbps'
      return 'kbps'
    case 'storage':
      if (canonicalValue >= 1_000_000_000_000_000) return 'PB'
      if (canonicalValue >= 1_000_000_000_000) return 'TB'
      if (canonicalValue >= 1_000_000_000) return 'GB'
      return 'MB'
    case 'instances':
      return 'instances'
    default:
      return dimension satisfies never
  }
}

export function formatSignificant(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  if (Number.isInteger(value)) return value.toLocaleString('en-US')
  const abs = Math.abs(value)
  if (abs >= 100) return Math.round(value).toLocaleString('en-US')
  if (abs >= 10) return Number(value.toFixed(1)).toLocaleString('en-US')
  return Number(value.toFixed(2)).toLocaleString('en-US')
}

export function formatQuantity(canonicalValue: number, unit: CapacityUnit): string {
  const scaled = fromCanonicalValue(canonicalValue, unit)
  if (unit === 'instances') {
    const rounded = Number.isInteger(scaled) ? scaled : Number(scaled.toFixed(1))
    return `${rounded.toLocaleString('en-US')} ${rounded === 1 ? 'instance' : 'instances'}`
  }
  return `${formatSignificant(scaled)} ${UNIT_DEFINITIONS[unit].label}`
}

export function formatPayloadSize(bytes: number): string {
  if (bytes >= 1_000_000) return `${formatSignificant(bytes / 1_000_000)} MB`
  if (bytes >= 1_000) return `${formatSignificant(bytes / 1_000)} KB`
  return `${formatSignificant(bytes)} B`
}

export function formatUserCount(users: number): string {
  if (users >= 1_000_000) return `${formatSignificant(users / 1_000_000)} million`
  if (users >= 1_000) return `${formatSignificant(users / 1_000)}k`
  return users.toLocaleString('en-US')
}

export function formatRetention(days: number): string {
  if (days === 365) return '1 year (365 days)'
  if (days % 365 === 0) return `${days / 365} years (${days} days)`
  return `${days} ${days === 1 ? 'day' : 'days'}`
}
