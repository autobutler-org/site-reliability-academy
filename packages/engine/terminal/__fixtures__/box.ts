import type { DirEntry, Observed, ProcessInfo, ProbeResult } from '../types'

const MEGABYTE = 1024 * 1024

export const proc = (pid: number, args: string, more: Partial<ProcessInfo> = {}): ProcessInfo => ({
  pid,
  ppid: 1,
  user: 'root',
  args,
  cwd: '/',
  startTime: 1000 + pid,
  nofile: 1024,
  openFiles: [],
  ...more,
})

export const processes = (...list: ProcessInfo[]): ProbeResult => ({
  kind: 'processes',
  processes: list,
})

export const disk = (freeMegabytes: number): ProbeResult => ({
  kind: 'disk',
  size: 32 * MEGABYTE,
  used: (32 - freeMegabytes) * MEGABYTE,
  available: freeMegabytes * MEGABYTE,
})

export const dir = (files: Readonly<Record<string, number>>): ProbeResult => ({
  kind: 'dir',
  exists: true,
  entries: Object.entries(files).map(([name, megabytes]): DirEntry => ({
    name,
    type: 'file',
    size: megabytes * MEGABYTE,
    inode: name,
  })),
})

export const file = (content: string): ProbeResult => ({
  kind: 'file',
  exists: true,
  size: content.length,
  inode: '1',
  mode: 0o644,
  content,
})

export const listeners = (ports: Readonly<Record<number, number>>): ProbeResult => ({
  kind: 'listeners',
  listeners: Object.entries(ports).map(([port, pid]) => ({
    proto: 'tcp',
    address: '0.0.0.0',
    port: Number(port),
    pid,
  })),
})

export const crontab = (...lines: string[]): ProbeResult => ({ kind: 'crontab', lines })

export const shown = (content: string | null): ProbeResult => ({ kind: 'gitShow', content })

export const commit = (id: string | null): ProbeResult => ({ kind: 'gitRef', commit: id })

export const ancestor = (isAncestor: boolean): ProbeResult => ({
  kind: 'gitIsAncestor',
  isAncestor,
})

export const withProbe = (observed: Observed, name: string, result: ProbeResult): Observed => ({
  ...observed,
  [name]: result,
})
