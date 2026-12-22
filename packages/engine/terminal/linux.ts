import type { DirEntry, Listener, Observed, ProcessInfo, Seeded, SeededSetup } from './types'

export const MISSION_SCRIPTS = '/opt/sra/missions'

export const linuxSetup = (
  mission: string,
  values: Readonly<Record<string, string | number>>
): SeededSetup => ({
  runtime: 'linux',
  snapshot: mission,
  script: [
    `${MISSION_SCRIPTS}/${mission} seed`,
    ...Object.entries(values).map(([name, value]) => `${name}=${value}`),
  ].join(' '),
})

export const num = (seeded: Seeded, name: string): number => Number(seeded.facts[name])

export function processesOf(observed: Observed, probe: string): readonly ProcessInfo[] {
  const result = observed[probe]
  return result?.kind === 'processes' ? result.processes : []
}

export function listenersOf(observed: Observed, probe: string): readonly Listener[] {
  const result = observed[probe]
  return result?.kind === 'listeners' ? result.listeners : []
}

export function entriesOf(observed: Observed, probe: string): readonly DirEntry[] {
  const result = observed[probe]
  return result?.kind === 'dir' && result.exists ? result.entries : []
}

export function crontabOf(observed: Observed, probe: string): readonly string[] {
  const result = observed[probe]
  return result?.kind === 'crontab' ? result.lines : []
}

export const commandOf = (process: ProcessInfo): string => {
  const program = process.args.split(' ')[0]
  return program.slice(program.lastIndexOf('/') + 1)
}

export const named = (processes: readonly ProcessInfo[], name: string): readonly ProcessInfo[] =>
  processes.filter((process) => commandOf(process) === name)

export const FREE_NEEDED = 0.25

export function freeShare(observed: Observed, probe: string): number {
  const result = observed[probe]
  return result?.kind === 'disk' && result.size > 0 ? result.available / result.size : 0
}

export const percent = (share: number): string => `${Math.floor(share * 100)}%`

export function shownOf(observed: Observed, probe: string): string | null {
  const result = observed[probe]
  return result?.kind === 'gitShow' ? result.content : null
}

export function commitOf(observed: Observed, probe: string): string | null {
  const result = observed[probe]
  return result?.kind === 'gitRef' ? result.commit : null
}

export function isAncestor(observed: Observed, probe: string): boolean {
  const result = observed[probe]
  return result?.kind === 'gitIsAncestor' && result.isAncestor
}

export const sets = (content: string | null, key: string, value: string | number): boolean =>
  new RegExp(`^\\s*${key}\\s*=\\s*${value}\\s*$`, 'm').test(content ?? '')
