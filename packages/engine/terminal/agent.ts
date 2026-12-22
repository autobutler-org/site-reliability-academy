import {
  PROBE_CONTENT_LIMIT,
  type DirEntry,
  type Listener,
  type Probe,
  type ProbeResult,
  type ProcessInfo,
} from './types'

export const AGENT_READY = '- READY'
export const AGENT_LINE_LIMIT = 1024

export interface AgentReply {
  readonly code: number
  readonly lines: readonly string[]
}

export const runRequest = (id: string, command: string): string => `${id} run ${command}\n`

export function probeRequest(id: string, probe: Probe): string {
  switch (probe.kind) {
    case 'file':
    case 'dir':
      return `${id} ${probe.kind} ${probe.path}\n`
    case 'disk':
      return `${id} disk ${probe.mount}\n`
    case 'processes':
    case 'listeners':
      return `${id} ${probe.kind}\n`
    case 'crontab':
      return `${id} crontab ${probe.user}\n`
    case 'gitRef':
      return `${id} gitRef ${probe.repo} ${probe.ref}\n`
    case 'gitIsAncestor':
      return `${id} gitIsAncestor ${probe.repo} ${probe.ancestor} ${probe.descendant}\n`
    case 'gitShow':
      return `${id} gitShow ${probe.repo} ${probe.ref}:${probe.path}\n`
    default: {
      const unhandled: never = probe
      return unhandled
    }
  }
}

export function takeReply(output: string, id: string): AgentReply | undefined {
  const lines = output.split('\n').map((line) => line.replace(/\r$/, ''))
  const begin = lines.indexOf(`${id} BEGIN`)
  if (begin < 0) return undefined
  const end = lines.findIndex(
    (line, index) => index > begin && new RegExp(`^${id} END \\d+$`).test(line)
  )
  if (end < 0) return undefined
  return { code: Number(lines[end].split(' ')[2]), lines: lines.slice(begin + 1, end) }
}

const utf8 = (base64: string): string =>
  new TextDecoder().decode(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)))

const sections = (lines: readonly string[]): Readonly<Record<string, readonly string[]>> =>
  lines.reduce<{ name: string; all: Record<string, string[]> }>(
    (found, line) =>
      /^#\w+$/.test(line)
        ? { name: line.slice(1), all: { ...found.all, [line.slice(1)]: [] } }
        : { ...found, all: { ...found.all, [found.name]: [...found.all[found.name], line] } },
    { name: 'ps', all: { ps: [] } }
  ).all

function processes(lines: readonly string[]): readonly ProcessInfo[] {
  const found = sections(lines)
  const startTimes = new Map(
    (found.stat ?? []).flatMap((line): [number, number][] => {
      const afterName = line.slice(line.lastIndexOf(')') + 2).split(' ')
      return line.includes(')') ? [[parseInt(line, 10), Number(afterName[19])]] : []
    })
  )
  const limits = new Map(
    (found.limits ?? []).flatMap((line): [number, number][] => {
      const match = /^\/proc\/(\d+)\/limits:Max open files\s+(\S+)/.exec(line)
      if (!match) return []
      return [[Number(match[1]), match[2] === 'unlimited' ? Infinity : Number(match[2])]]
    })
  )
  const links = (found.links ?? []).flatMap((line) => {
    const match = /^'\/proc\/(\d+)\/(cwd|fd\/\d+)' -> '(.*)'$/.exec(line)
    return match ? [{ pid: Number(match[1]), what: match[2], target: match[3] }] : []
  })
  return found.ps.flatMap((line): ProcessInfo[] => {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line)
    if (!match) return []
    const pid = Number(match[1])
    const mine = links.filter((link) => link.pid === pid)
    return [
      {
        pid,
        ppid: Number(match[2]),
        user: match[3],
        args: match[4],
        cwd: mine.find((link) => link.what === 'cwd')?.target ?? '',
        startTime: startTimes.get(pid) ?? 0,
        nofile: limits.get(pid) ?? 0,
        openFiles: mine.filter((link) => link.what !== 'cwd').map((link) => link.target),
      },
    ]
  })
}

function listeners(lines: readonly string[]): readonly Listener[] {
  return lines.flatMap((line): Listener[] => {
    const local = line.trim().split(/\s+/)[3]
    if (!local?.includes(':')) return []
    const colon = local.lastIndexOf(':')
    const socket = {
      proto: 'tcp',
      address: local.slice(0, colon),
      port: Number(local.slice(colon + 1)),
    }
    const pids = [...line.matchAll(/pid=(\d+)/g)].map((match) => Number(match[1]))
    return pids.length ? pids.map((pid) => ({ ...socket, pid })) : [{ ...socket, pid: 0 }]
  })
}

const COMMIT_ID = /^[0-9a-f]{40}$/
const FILE_TYPE_MASK = 0xf000
const REGULAR_FILE = 0x8000
const DIRECTORY = 0x4000

function entries(lines: readonly string[]): readonly DirEntry[] {
  return lines.flatMap((line): DirEntry[] => {
    const match = /^([0-9a-f]+) (\d+) (\d+) (.*)$/.exec(line)
    if (!match) return []
    const type = parseInt(match[1], 16) & FILE_TYPE_MASK
    return [
      {
        name: match[4].slice(match[4].lastIndexOf('/') + 1),
        type: type === REGULAR_FILE ? 'file' : type === DIRECTORY ? 'dir' : 'other',
        size: Number(match[2]),
        inode: match[3],
      },
    ]
  })
}

export function parseReply(probe: Probe, reply: AgentReply): ProbeResult {
  switch (probe.kind) {
    case 'file': {
      if (reply.code !== 0 || !reply.lines.length) return { kind: 'file', exists: false }
      const [size, inode, mode] = reply.lines[0].split(' ')
      return {
        kind: 'file',
        exists: true,
        size: Number(size),
        inode,
        mode: parseInt(mode, 8),
        content: utf8(reply.lines.slice(1).join('')).slice(0, PROBE_CONTENT_LIMIT),
      }
    }
    case 'dir':
      return reply.code === 0
        ? { kind: 'dir', exists: true, entries: entries(reply.lines) }
        : { kind: 'dir', exists: false }
    case 'disk': {
      const [blockSize, blocks, free, available] = (reply.lines[0] ?? '').split(' ').map(Number)
      return reply.code === 0 && blocks
        ? {
            kind: 'disk',
            size: blockSize * blocks,
            used: blockSize * (blocks - free),
            available: blockSize * available,
          }
        : { kind: 'disk', size: 0, used: 0, available: 0 }
    }
    case 'processes':
      return { kind: 'processes', processes: processes(reply.lines) }
    case 'listeners':
      return { kind: 'listeners', listeners: listeners(reply.lines) }
    case 'crontab':
      return { kind: 'crontab', lines: reply.code === 0 ? reply.lines : [] }
    case 'gitRef': {
      const commit = reply.lines[0] ?? ''
      return { kind: 'gitRef', commit: reply.code === 0 && COMMIT_ID.test(commit) ? commit : null }
    }
    case 'gitIsAncestor':
      return { kind: 'gitIsAncestor', isAncestor: reply.code === 0 }
    case 'gitShow':
      return {
        kind: 'gitShow',
        content: reply.code === 0 ? utf8(reply.lines.join('')).slice(0, PROBE_CONTENT_LIMIT) : null,
      }
    default: {
      const unhandled: never = probe
      return unhandled
    }
  }
}
