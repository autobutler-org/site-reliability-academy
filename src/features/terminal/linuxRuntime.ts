import {
  AGENT_LINE_LIMIT,
  parseReply,
  probeRequest,
  runRequest,
  takeReply,
  type AgentReply,
  type Observed,
  type Probe,
  type Seeded,
} from '@sra/engine/terminal'
import type { MissionRuntime, TerminalLike } from './runtime'

export const TERMINAL_PORT = 0
export const AGENT_PORT = 1
export type SerialPort = typeof TERMINAL_PORT | typeof AGENT_PORT

export interface LinuxBox {
  readonly onOutput: (port: SerialPort, listener: (byte: number) => void) => void
  readonly send: (port: SerialPort, bytes: Uint8Array) => void
  readonly restore: (snapshot: ArrayBuffer) => Promise<void>
  readonly destroy: () => Promise<void>
}

export interface LinuxHost {
  readonly snapshot: (name: string) => Promise<ArrayBuffer>
  readonly boot: (snapshot: ArrayBuffer) => Promise<LinuxBox>
}

export interface LinuxRuntime extends MissionRuntime {
  readonly run: (command: string) => Promise<AgentReply>
}

export interface LinuxRuntimeOptions {
  readonly onCommand?: () => void | Promise<void>
  readonly quietMs?: number
  readonly replyTimeoutMs?: number
}

const DIM = '\x1b[2m'
const RESET = '\x1b[0m'
const CLEAR = '\x1b[2J\x1b[3J\x1b[H'
const KILL_LINE = '\x15'
const REDRAW = '\x0c'
const NEWLINE = 10

export function createLinuxRuntime(
  host: LinuxHost,
  { onCommand, quietMs = 1000, replyTimeoutMs = 30_000 }: LinuxRuntimeOptions = {}
): LinuxRuntime {
  const encoder = new TextEncoder()
  let decoder = new TextDecoder()
  let box: LinuxBox | undefined
  let snapshot: ArrayBuffer | undefined
  let seeded: Seeded | undefined
  let term: TerminalLike | undefined
  let subscription: { dispose(): void } | undefined
  let agentOutput = ''
  let agentSpoke = () => {}
  let queue: Promise<unknown> = Promise.resolve()
  let requests = 0
  let dimmed = false
  let entered = false
  let quiet: ReturnType<typeof setTimeout> | undefined

  const started = () => {
    if (!box) throw new Error('the box has not started')
    return box
  }

  const stopWaiting = () => {
    clearTimeout(quiet)
    quiet = undefined
    entered = false
  }

  const waitForQuiet = () => {
    clearTimeout(quiet)
    quiet = setTimeout(() => {
      stopWaiting()
      void onCommand?.()
    }, quietMs)
  }

  const fromTerminalPort = (byte: number) => {
    term?.write(decoder.decode(Uint8Array.of(byte), { stream: true }))
    if (dimmed && byte === NEWLINE) {
      dimmed = false
      term?.write(RESET)
    }
    if (entered) waitForQuiet()
  }

  const fromAgentPort = (byte: number) => {
    agentOutput += String.fromCharCode(byte)
    if (byte === NEWLINE) agentSpoke()
  }

  const exchange = (id: string, line: string): Promise<AgentReply> => {
    if (line.length > AGENT_LINE_LIMIT) throw new Error('the request is too long for the agent')
    const target = started()
    return new Promise<AgentReply>((resolve, reject) => {
      const timer = setTimeout(() => {
        agentSpoke = () => {}
        reject(new Error(`the box did not answer \`${line.trim()}\``))
      }, replyTimeoutMs)
      agentSpoke = () => {
        const reply = takeReply(agentOutput, id)
        if (!reply) return
        clearTimeout(timer)
        agentSpoke = () => {}
        agentOutput = ''
        resolve(reply)
      }
      target.send(AGENT_PORT, encoder.encode(line))
    })
  }

  const request = (line: (id: string) => string): Promise<AgentReply> => {
    const next = queue.then(() => {
      const id = `r${++requests}`
      return exchange(id, line(id))
    })
    queue = next.catch(() => undefined)
    return next
  }

  const run = (command: string) => request((id) => runRequest(id, command))

  const seedBox = async (next: Seeded) => {
    if (next.setup.runtime !== 'linux') throw new Error('the linux runtime needs a linux setup')
    const reply = await run(next.setup.script)
    if (reply.code !== 0) throw new Error(`seeding the box failed:\n${reply.lines.join('\n')}`)
  }

  const showPrompt = async (target: TerminalLike) => {
    await run(`stty -F /dev/ttyS0 rows ${target.rows} cols ${target.cols}`)
    target.write(CLEAR)
    started().send(TERMINAL_PORT, encoder.encode(REDRAW))
  }

  const start = async (next: Seeded) => {
    if (next.setup.runtime !== 'linux') throw new Error('the linux runtime needs a linux setup')
    seeded = next
    const state = await host.snapshot(next.setup.snapshot)
    const booted = await host.boot(state)
    snapshot = state
    box = booted
    booted.onOutput(TERMINAL_PORT, fromTerminalPort)
    booted.onOutput(AGENT_PORT, fromAgentPort)
    await seedBox(next)
  }

  const reset = async () => {
    if (!seeded || !snapshot) return
    stopWaiting()
    await queue
    await started().restore(snapshot)
    agentOutput = ''
    decoder = new TextDecoder()
    dimmed = false
    await seedBox(seeded)
    if (term) await showPrompt(term)
  }

  const probe = async (probes: Readonly<Record<string, Probe>>): Promise<Observed> => {
    const replies = await Promise.all(
      Object.entries(probes).map(
        async ([name, p]) =>
          [name, parseReply(p, await request((id) => probeRequest(id, p)))] as const
      )
    )
    return Object.fromEntries(replies)
  }

  const attach = (target: TerminalLike) => {
    subscription?.dispose()
    term = target
    subscription = target.onData((data) => {
      box?.send(TERMINAL_PORT, encoder.encode(data))
      if (!data.includes('\r')) return
      entered = true
      waitForQuiet()
    })
    void showPrompt(target)
  }

  const suggest = (comment: string, command: string) => {
    if (!box || !term) return
    term.write(DIM)
    dimmed = true
    box.send(TERMINAL_PORT, encoder.encode(`${KILL_LINE}# ${comment}\r${command}`))
  }

  const destroy = () => {
    stopWaiting()
    subscription?.dispose()
    subscription = undefined
    term = undefined
    agentSpoke = () => {}
    void box?.destroy()
    box = undefined
    snapshot = undefined
  }

  return { start, reset, probe, attach, suggest, destroy, run }
}
