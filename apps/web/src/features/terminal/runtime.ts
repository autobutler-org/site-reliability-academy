import type { Observed, Probe, Seeded } from '@sra/engine/terminal'

export interface TerminalLike {
  readonly cols: number
  readonly rows: number
  write(data: string): void
  onData(listener: (data: string) => void): { dispose(): void }
}

export interface MissionRuntime {
  readonly start: (seeded: Seeded) => Promise<void>
  readonly reset: () => Promise<void>
  readonly probe: (probes: Readonly<Record<string, Probe>>) => Promise<Observed>
  readonly attach: (term: TerminalLike) => void
  readonly suggest: (comment: string, command: string) => void
  readonly destroy: () => void
}
