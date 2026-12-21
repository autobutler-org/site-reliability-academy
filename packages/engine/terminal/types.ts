export type RuntimeKind = 'shell' | 'linux'

export type Probe =
  | { readonly kind: 'file'; readonly path: string }
  | { readonly kind: 'dir'; readonly path: string }
  | { readonly kind: 'disk'; readonly mount: string }
  | { readonly kind: 'processes' }
  | { readonly kind: 'listeners' }
  | { readonly kind: 'crontab'; readonly user: string }
  | { readonly kind: 'gitRef'; readonly repo: string; readonly ref: string }
  | {
      readonly kind: 'gitIsAncestor'
      readonly repo: string
      readonly ancestor: string
      readonly descendant: string
    }
  | { readonly kind: 'gitShow'; readonly repo: string; readonly ref: string; readonly path: string }

export const PROBE_CONTENT_LIMIT = 64 * 1024

export type FileResult =
  | { readonly kind: 'file'; readonly exists: false }
  | {
      readonly kind: 'file'
      readonly exists: true
      readonly size: number
      readonly inode: string
      readonly mode: number
      readonly content: string
    }

export interface DirEntry {
  readonly name: string
  readonly type: 'file' | 'dir' | 'other'
  readonly size: number
  readonly inode: string
}

export type DirResult =
  | { readonly kind: 'dir'; readonly exists: false }
  | { readonly kind: 'dir'; readonly exists: true; readonly entries: readonly DirEntry[] }

export interface DiskResult {
  readonly kind: 'disk'
  readonly size: number
  readonly used: number
  readonly available: number
}

export interface ProcessInfo {
  readonly pid: number
  readonly ppid: number
  readonly user: string
  readonly args: string
  readonly cwd: string
  readonly startTime: number
  readonly nofile: number
  readonly openFiles: readonly string[]
}

export interface ProcessesResult {
  readonly kind: 'processes'
  readonly processes: readonly ProcessInfo[]
}

export interface Listener {
  readonly proto: string
  readonly address: string
  readonly port: number
  readonly pid: number
}

export interface ListenersResult {
  readonly kind: 'listeners'
  readonly listeners: readonly Listener[]
}

export interface CrontabResult {
  readonly kind: 'crontab'
  readonly lines: readonly string[]
}

export interface GitRefResult {
  readonly kind: 'gitRef'
  readonly commit: string | null
}

export interface GitIsAncestorResult {
  readonly kind: 'gitIsAncestor'
  readonly isAncestor: boolean
}

export interface GitShowResult {
  readonly kind: 'gitShow'
  readonly content: string | null
}

export type ProbeResult =
  | FileResult
  | DirResult
  | DiskResult
  | ProcessesResult
  | ListenersResult
  | CrontabResult
  | GitRefResult
  | GitIsAncestorResult
  | GitShowResult

export type Observed = Readonly<Record<string, ProbeResult>>

export type SeededSetup =
  | {
      readonly runtime: 'shell'
      readonly files: Readonly<Record<string, string>>
      readonly gzip: readonly string[]
    }
  | { readonly runtime: 'linux'; readonly snapshot: string; readonly script: string }

export interface Seeded {
  readonly seed: number
  readonly facts: Readonly<Record<string, string | number>>
  readonly setup: SeededSetup
}

export interface GoalPart {
  readonly id: string
  readonly met: boolean
  readonly text: string
}

export type MissionSender = 'Morgan' | 'Kai' | 'Alex' | 'Taylor' | 'PagerDoody'

export interface Message {
  readonly from: MissionSender
  readonly text: string
}

export interface SolutionStep {
  readonly look: (s: Seeded, o: Observed) => string
  readonly act?: (s: Seeded, o: Observed) => string
  readonly done: (s: Seeded, o: Observed) => boolean
  readonly why: { readonly look: string; readonly act?: string }
}

export interface Mission {
  readonly id: string
  readonly runtime: RuntimeKind
  readonly title: string
  readonly situation: readonly Message[]
  readonly seed: (seed: number) => Seeded
  readonly probes: (seeded: Seeded) => Readonly<Record<string, Probe>>
  readonly goal: (seeded: Seeded, observed: Observed) => readonly GoalPart[]
  readonly hints: readonly [string, string] | readonly [string, string, string]
  readonly solution: readonly SolutionStep[]
}
