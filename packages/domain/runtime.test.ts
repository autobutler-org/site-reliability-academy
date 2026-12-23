import { describe, expect, it } from 'vitest'

import type { RunsIn, TelemetryMode } from './contract/scenario'
import {
  capabilityForRuntime,
  LabRuntimeSpecSchema,
  parseLabRuntimeSpec,
  parseRuntimeCapability,
  parseRuntimeKind,
  parseRuntimeMode,
  RuntimeCapabilitySchema,
  RuntimeKindSchema,
  runtimeModeOf,
  RuntimeModeSchema,
  runtimeSpecForRunsIn,
  selectRuntime,
  type LabRuntimeSpec,
  type RuntimeCapability,
  type RuntimeKind,
} from './runtime'

describe('runtime schemas and parsers', () => {
  it('expose modes, capabilities, runtime kinds, and spec parsing', () => {
    expect(RuntimeModeSchema.options).toEqual(['browser', 'cluster'])
    expect(RuntimeCapabilitySchema.options).toEqual([
      'feauxbernetes',
      'linux-shell',
      'v86-linux',
      'browser-k8s',
      'netpath',
      'cluster-runner',
      'telemetry',
    ])
    expect(RuntimeKindSchema.options).toEqual([
      'feauxbernetes',
      'linux-shell',
      'v86-linux',
      'browser-k8s',
      'netpath',
      'cluster-runner',
    ])

    expect(parseRuntimeMode('browser')).toEqual({ kind: 'ok', value: 'browser' })
    expect(parseRuntimeMode('invalid').kind).toBe('err')
    expect(parseRuntimeCapability('linux-shell')).toEqual({ kind: 'ok', value: 'linux-shell' })
    expect(parseRuntimeCapability('docker').kind).toBe('err')
    expect(parseRuntimeKind('cluster-runner')).toEqual({ kind: 'ok', value: 'cluster-runner' })
    expect(parseRuntimeKind('unknown').kind).toBe('err')

    const validSpec: LabRuntimeSpec = {
      requiredCapabilities: ['telemetry'],
      memoryBudgetMb: 512,
      telemetry: 'simulated',
      fallbackOrder: ['browser-k8s', 'feauxbernetes'],
    }
    expect(LabRuntimeSpecSchema.safeParse(validSpec).success).toBe(true)
    expect(parseLabRuntimeSpec(validSpec)).toEqual({ kind: 'ok', value: validSpec })
    expect(
      parseLabRuntimeSpec({
        requiredCapabilities: [],
        memoryBudgetMb: 0,
        telemetry: 'none',
        fallbackOrder: [],
      }).kind
    ).toBe('err')
  })
})

describe('runtimeModeOf and capabilityForRuntime', () => {
  it.each<[RuntimeKind, 'browser' | 'cluster', RuntimeCapability]>([
    ['feauxbernetes', 'browser', 'feauxbernetes'],
    ['linux-shell', 'browser', 'linux-shell'],
    ['v86-linux', 'browser', 'v86-linux'],
    ['browser-k8s', 'browser', 'browser-k8s'],
    ['netpath', 'browser', 'netpath'],
    ['cluster-runner', 'cluster', 'cluster-runner'],
  ])('maps %s to mode %s and capability %s', (kind, expectedMode, expectedCapability) => {
    expect(runtimeModeOf(kind)).toBe(expectedMode)
    expect(capabilityForRuntime(kind)).toBe(expectedCapability)
  })
})

describe('selectRuntime', () => {
  it('selects the first compatible candidate without fallback', () => {
    const spec: LabRuntimeSpec = {
      requiredCapabilities: [],
      memoryBudgetMb: 256,
      telemetry: 'simulated',
      fallbackOrder: ['feauxbernetes', 'cluster-runner'],
    }

    expect(selectRuntime(spec, ['feauxbernetes', 'telemetry'])).toEqual({
      kind: 'ok',
      value: {
        runtime: 'feauxbernetes',
        mode: 'browser',
        memoryBudgetMb: 256,
        telemetry: 'simulated',
        usedFallback: false,
        skipped: [],
      },
    })
  })

  it('falls back in declared order and records why earlier candidates were skipped', () => {
    const spec: LabRuntimeSpec = {
      requiredCapabilities: [],
      memoryBudgetMb: 512,
      telemetry: 'none',
      fallbackOrder: ['v86-linux', 'linux-shell'],
    }

    expect(selectRuntime(spec, ['feauxbernetes', 'linux-shell'])).toEqual({
      kind: 'ok',
      value: {
        runtime: 'linux-shell',
        mode: 'browser',
        memoryBudgetMb: 512,
        telemetry: 'none',
        usedFallback: true,
        skipped: [
          {
            runtime: 'v86-linux',
            mode: 'browser',
            missingCapabilities: ['v86-linux'],
            telemetryUnsupported: false,
          },
        ],
      },
    })
  })

  it('requires cluster mode for live telemetry and falls back from browser candidates', () => {
    const spec: LabRuntimeSpec = {
      requiredCapabilities: ['telemetry'],
      memoryBudgetMb: 4096,
      telemetry: 'live',
      fallbackOrder: ['browser-k8s', 'feauxbernetes', 'cluster-runner'],
    }

    expect(
      selectRuntime(spec, ['browser-k8s', 'feauxbernetes', 'cluster-runner', 'telemetry'])
    ).toEqual({
      kind: 'ok',
      value: {
        runtime: 'cluster-runner',
        mode: 'cluster',
        memoryBudgetMb: 4096,
        telemetry: 'live',
        usedFallback: true,
        skipped: [
          {
            runtime: 'browser-k8s',
            mode: 'browser',
            missingCapabilities: [],
            telemetryUnsupported: true,
          },
          {
            runtime: 'feauxbernetes',
            mode: 'browser',
            missingCapabilities: [],
            telemetryUnsupported: true,
          },
        ],
      },
    })
  })

  it('deduplicates required capabilities and reports missing requirements when none match', () => {
    const spec: LabRuntimeSpec = {
      requiredCapabilities: ['telemetry', 'feauxbernetes'],
      memoryBudgetMb: 256,
      telemetry: 'simulated',
      fallbackOrder: ['feauxbernetes'],
    }

    expect(selectRuntime(spec, [])).toEqual({
      kind: 'err',
      error: {
        kind: 'no_compatible_runtime',
        attempts: [
          {
            runtime: 'feauxbernetes',
            mode: 'browser',
            missingCapabilities: ['feauxbernetes', 'telemetry'],
            telemetryUnsupported: false,
          },
        ],
      },
    })
  })

  it('returns no_runtime_candidates when fallbackOrder is empty', () => {
    const emptySpec: LabRuntimeSpec = {
      requiredCapabilities: [],
      memoryBudgetMb: 256,
      telemetry: 'none',
      fallbackOrder: [],
    }

    expect(selectRuntime(emptySpec, ['feauxbernetes'])).toEqual({
      kind: 'err',
      error: { kind: 'no_runtime_candidates' },
    })
  })
})

describe('runtimeSpecForRunsIn', () => {
  it('builds specs for browser, cluster, and both exercises', () => {
    expect(
      runtimeSpecForRunsIn('browser', { memoryBudgetMb: 256, telemetry: 'simulated' })
    ).toEqual({
      requiredCapabilities: [],
      memoryBudgetMb: 256,
      telemetry: 'simulated',
      fallbackOrder: ['feauxbernetes'],
    })

    expect(runtimeSpecForRunsIn('cluster', { memoryBudgetMb: 4096, telemetry: 'live' })).toEqual({
      requiredCapabilities: [],
      memoryBudgetMb: 4096,
      telemetry: 'live',
      fallbackOrder: ['cluster-runner'],
    })

    expect(runtimeSpecForRunsIn('both', { memoryBudgetMb: 512, telemetry: 'simulated' })).toEqual({
      requiredCapabilities: [],
      memoryBudgetMb: 512,
      telemetry: 'simulated',
      fallbackOrder: ['browser-k8s', 'feauxbernetes', 'cluster-runner'],
    })
  })
})

describe('exhaustive checks on values past the type boundary', () => {
  it('throws on invalid runtime kind, telemetry mode, or runsIn values', () => {
    const strayRuntime: unknown = 'docker'
    // @ts-expect-error -- exercises the assertNever guard for untyped data past a boundary
    const badRuntime: RuntimeKind = strayRuntime
    expect(() => runtimeModeOf(badRuntime)).toThrow('Unhandled case')
    expect(() => capabilityForRuntime(badRuntime)).toThrow('Unhandled case')

    const strayTelemetry: unknown = 'metrics-only'
    // @ts-expect-error -- exercises the assertNever guard for untyped telemetry data
    const badTelemetry: TelemetryMode = strayTelemetry
    expect(() =>
      selectRuntime(
        {
          requiredCapabilities: [],
          memoryBudgetMb: 256,
          telemetry: badTelemetry,
          fallbackOrder: ['feauxbernetes'],
        },
        ['feauxbernetes', 'telemetry']
      )
    ).toThrow('Unhandled case')

    const strayRunsIn: unknown = 'hybrid'
    // @ts-expect-error -- exercises the assertNever guard for untyped runsIn data
    const badRunsIn: RunsIn = strayRunsIn
    expect(() =>
      runtimeSpecForRunsIn(badRunsIn, { memoryBudgetMb: 256, telemetry: 'none' })
    ).toThrow('Unhandled case')
  })
})
