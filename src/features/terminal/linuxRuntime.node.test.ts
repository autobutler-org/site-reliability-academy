import { describe, expect, it, vi } from 'vitest'

import { AGENT_READY, type Seeded } from '@sra/engine/terminal'
import {
  AGENT_PORT,
  createLinuxRuntime,
  TERMINAL_PORT,
  type LinuxBox,
  type LinuxHost,
  type SerialPort,
} from './linuxRuntime'
import type { TerminalLike } from './runtime'

const SEEDED: Seeded = {
  seed: 1,
  facts: {},
  setup: { runtime: 'linux', snapshot: 'port-taken', script: '/opt/sra/missions/port-taken seed' },
}

type Answer = (kind: string, argument: string) => { code: number; lines: string[] } | undefined

/** A box that speaks the guest agent's protocol on the agent port and echoes on the terminal's. */
function fakeHost(answer: Answer = () => ({ code: 0, lines: [] })) {
  const listeners: Record<SerialPort, ((byte: number) => void)[]> = { 0: [], 1: [] }
  const requests: string[] = []
  const typed: string[] = []
  const restored: ArrayBuffer[] = []
  const snapshots: string[] = []
  let destroyed = false
  const emit = (port: SerialPort, text: string) => {
    for (const byte of new TextEncoder().encode(text)) listeners[port].forEach((to) => to(byte))
  }
  const box: LinuxBox = {
    onOutput: (port, listener) => void listeners[port].push(listener),
    send: (port, bytes) => {
      const text = new TextDecoder().decode(bytes)
      if (port === TERMINAL_PORT) return void typed.push(text)
      const [id, kind, ...rest] = text.trimEnd().split(' ')
      requests.push(text.trimEnd().slice(id.length + 1))
      const reply = answer(kind, rest.join(' '))
      if (!reply) return
      queueMicrotask(() =>
        emit(
          AGENT_PORT,
          [`${id} BEGIN`, ...reply.lines, `${id} END ${reply.code}`, ''].join('\r\n')
        )
      )
    },
    restore: (state) => Promise.resolve(void restored.push(state)),
    destroy: () => Promise.resolve(void (destroyed = true)),
  }
  const host: LinuxHost = {
    snapshot: (name) => {
      snapshots.push(name)
      return Promise.resolve(new ArrayBuffer(8))
    },
    boot: () => {
      queueMicrotask(() => emit(AGENT_PORT, `${AGENT_READY}\r\n`))
      return Promise.resolve(box)
    },
  }
  return { host, emit, requests, typed, restored, snapshots, destroyed: () => destroyed }
}

function fakeTerminal() {
  let output = ''
  let listener: ((data: string) => void) | undefined
  let disposed = 0
  const term: TerminalLike = {
    cols: 100,
    rows: 16,
    write: (data) => void (output += data),
    onData: (next) => {
      listener = next
      return { dispose: () => void disposed++ }
    },
  }
  return {
    term,
    output: () => output,
    type: (data: string) => listener?.(data),
    disposed: () => disposed,
  }
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

describe('the linux runtime', () => {
  it('starts by loading the mission’s snapshot and running its seed script', async () => {
    const box = fakeHost()
    const runtime = createLinuxRuntime(box.host)
    await runtime.start(SEEDED)
    expect(box.snapshots).toEqual(['port-taken'])
    expect(box.requests).toEqual(['run /opt/sra/missions/port-taken seed'])
  })

  it('refuses a shell setup, a failed seed step and a request the agent can’t take', async () => {
    const runtime = createLinuxRuntime(fakeHost().host)
    const shell: Seeded = { seed: 1, facts: {}, setup: { runtime: 'shell', files: {}, gzip: [] } }
    await expect(runtime.start(shell)).rejects.toThrow('linux setup')
    await expect(runtime.probe({ p: { kind: 'processes' } })).rejects.toThrow('not started')

    const failing = createLinuxRuntime(
      fakeHost(() => ({ code: 2, lines: ['mv: no such file'] })).host
    )
    await expect(failing.start(SEEDED)).rejects.toThrow('mv: no such file')

    await runtime.start(SEEDED)
    await expect(runtime.run('x'.repeat(2000))).rejects.toThrow('too long')
    expect((await runtime.run('true')).code).toBe(0)
  })

  it('answers probes with parsed results, one request at a time', async () => {
    const box = fakeHost((kind) =>
      kind === 'disk'
        ? { code: 0, lines: ['4096 8192 2048 2048'] }
        : kind === 'crontab'
          ? { code: 0, lines: ['0 2 * * * backup'] }
          : { code: 0, lines: [] }
    )
    const runtime = createLinuxRuntime(box.host)
    await runtime.start(SEEDED)
    const observed = await runtime.probe({
      disk: { kind: 'disk', mount: '/var/log' },
      cron: { kind: 'crontab', user: 'root' },
    })
    expect(observed).toEqual({
      disk: { kind: 'disk', size: 33554432, used: 25165824, available: 8388608 },
      cron: { kind: 'crontab', lines: ['0 2 * * * backup'] },
    })
    expect(box.requests.slice(1)).toEqual(['disk /var/log', 'crontab root'])
    expect(await runtime.probe({ git: { kind: 'gitRef', repo: '/r', ref: 'main' } })).toEqual({
      git: { kind: 'gitRef', commit: null },
    })
    expect(box.requests.at(-1)).toBe('gitRef /r main')
  })

  it('gives up on a box that does not answer, and takes the next request', async () => {
    let silent = false
    const box = fakeHost(() => (silent ? undefined : { code: 0, lines: [] }))
    const runtime = createLinuxRuntime(box.host, { replyTimeoutMs: 20 })
    await runtime.start(SEEDED)
    silent = true
    await expect(runtime.run('sleep 100')).rejects.toThrow('did not answer `r2 run sleep 100`')
    silent = false
    expect((await runtime.run('true')).code).toBe(0)
  })

  it('carries keystrokes to the box and its output to the terminal', async () => {
    const box = fakeHost()
    const runtime = createLinuxRuntime(box.host)
    const { term, output, type, disposed } = fakeTerminal()
    await runtime.start(SEEDED)
    runtime.attach(term)
    await settle()
    expect(box.requests).toContain('run stty -F /dev/ttyS0 rows 16 cols 100')
    expect(output()).toContain('\x1b[2J')
    expect(box.typed).toEqual(['\x0c'])

    type('ls')
    box.emit(TERMINAL_PORT, 'inkwell-box:~# ls café\r\n')
    expect(box.typed.at(-1)).toBe('ls')
    expect(output()).toContain('inkwell-box:~# ls café\r\n')

    runtime.attach(term)
    expect(disposed()).toBe(1)
  })

  it('Show me types a dimmed comment line and then the command, without Enter', async () => {
    const box = fakeHost()
    const runtime = createLinuxRuntime(box.host)
    const { term, output } = fakeTerminal()
    runtime.suggest('nothing to type into yet', 'true')
    await runtime.start(SEEDED)
    runtime.attach(term)
    await settle()
    runtime.suggest('ss lists listening ports', 'ss -ltnp')
    expect(box.typed.at(-1)).toBe('\x15# ss lists listening ports\rss -ltnp')
    box.emit(TERMINAL_PORT, '# ss lists listening ports\r\n~# ss -ltnp')
    expect(output()).toContain('\x1b[2m# ss lists listening ports\r\n\x1b[0m~# ss -ltnp')
    expect(box.typed.at(-1)).not.toMatch(/ss -ltnp\r/)
  })

  it('checks the goal once the terminal has been quiet after Enter', async () => {
    vi.useFakeTimers()
    try {
      const box = fakeHost()
      const onCommand = vi.fn()
      const runtime = createLinuxRuntime(box.host, { onCommand, quietMs: 1000 })
      const { term, type } = fakeTerminal()
      await runtime.start(SEEDED)
      runtime.attach(term)

      type('l')
      box.emit(TERMINAL_PORT, 'l')
      await vi.advanceTimersByTimeAsync(5000)
      expect(onCommand).not.toHaveBeenCalled()

      type('s\r')
      await vi.advanceTimersByTimeAsync(900)
      box.emit(TERMINAL_PORT, 'still printing\r\n')
      await vi.advanceTimersByTimeAsync(900)
      expect(onCommand).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(200)
      expect(onCommand).toHaveBeenCalledTimes(1)

      box.emit(TERMINAL_PORT, 'a late line\r\n')
      await vi.advanceTimersByTimeAsync(5000)
      expect(onCommand).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('reset restores the snapshot, seeds again and redraws the prompt', async () => {
    const box = fakeHost()
    const runtime = createLinuxRuntime(box.host)
    const { term } = fakeTerminal()
    await runtime.reset()
    expect(box.restored).toHaveLength(0)
    await runtime.start(SEEDED)
    runtime.attach(term)
    await settle()
    await runtime.reset()
    expect(box.restored).toHaveLength(1)
    expect(box.requests.filter((request) => request.endsWith('port-taken seed'))).toHaveLength(2)
    expect(box.typed).toEqual(['\x0c', '\x0c'])
  })

  it('destroy stops the box and lets go of the terminal', async () => {
    const box = fakeHost()
    const runtime = createLinuxRuntime(box.host)
    const { term, type, disposed } = fakeTerminal()
    await runtime.start(SEEDED)
    runtime.attach(term)
    await settle()
    runtime.destroy()
    expect(box.destroyed()).toBe(true)
    expect(disposed()).toBe(1)
    type('ls\r')
    expect(box.typed).toEqual(['\x0c'])
    await expect(runtime.run('true')).rejects.toThrow('not started')
  })
})
