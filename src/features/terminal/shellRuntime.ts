import { Bash } from 'just-bash'

import {
  HOME,
  PROBE_CONTENT_LIMIT,
  type DirEntry,
  type Observed,
  type Probe,
  type ProbeResult,
  type Seeded,
} from '@sra/engine/terminal'
import { gzipCommands } from './gzipCommands'
import { createLineEditor, type LineEditor } from './lineEditor'
import type { MissionRuntime, TerminalLike } from './runtime'

export interface ShellResult {
  readonly stdout: string
  readonly stderr: string
  readonly exitCode: number
}

export interface ShellRuntime extends MissionRuntime {
  readonly exec: (line: string) => Promise<ShellResult>
  readonly cwd: () => string
}

const BASE_ENV = { HOME, USER: 'user', LOGNAME: 'user', HOSTNAME: 'inkwell', TERM: 'xterm' }

const toTerminal = (text: string) => text.replace(/\r?\n/g, '\r\n')

const errorResult = (error: unknown): ShellResult => ({
  stdout: '',
  stderr: `${error instanceof Error ? error.message : String(error)}\n`,
  exitCode: 1,
})

export function createShellRuntime(onCommand?: () => void | Promise<void>): ShellRuntime {
  let bash: Bash | undefined
  let seeded: Seeded | undefined
  let env: Record<string, string> = { ...BASE_ENV }
  let editor: LineEditor | undefined
  let term: TerminalLike | undefined
  let subscription: { dispose(): void } | undefined

  const cwd = () => env.PWD || HOME
  const shortCwd = () => {
    const dir = cwd()
    return dir === HOME ? '~' : dir.startsWith(`${HOME}/`) ? `~${dir.slice(HOME.length)}` : dir
  }

  const started = () => {
    if (!bash) throw new Error('the shell has not started')
    return bash
  }

  const start = async (next: Seeded) => {
    if (next.setup.runtime !== 'shell') throw new Error('the shell runtime needs a shell setup')
    seeded = next
    env = { ...BASE_ENV, PWD: HOME }
    const shell = new Bash({
      files: { ...next.setup.files },
      env,
      cwd: HOME,
      customCommands: gzipCommands,
    })
    bash = shell
    await shell.fs.mkdir(HOME, { recursive: true })
    if (next.setup.gzip.length) await shell.exec(`gzip ${next.setup.gzip.join(' ')}`)
  }

  const reset = async () => {
    if (!seeded) return
    await start(seeded)
    term?.write('\x1b[2J\x1b[3J\x1b[H')
    editor?.showPrompt()
  }

  const exec = async (line: string): Promise<ShellResult> => {
    const result = await started().exec(line, { env, cwd: cwd() })
    if (result.env) env = { ...result.env }
    return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode }
  }

  const answer = async (probe: Probe): Promise<ProbeResult> => {
    const fs = started().fs
    const stat = async (path: string) => ((await fs.exists(path)) ? fs.stat(path) : undefined)
    if (probe.kind === 'file') {
      const found = await stat(probe.path)
      if (!found?.isFile) return { kind: 'file', exists: false }
      const content = await fs.readFile(probe.path)
      return {
        kind: 'file',
        exists: true,
        size: found.size,
        inode: found.identity ?? probe.path,
        mode: found.mode,
        content: content.slice(0, PROBE_CONTENT_LIMIT),
      }
    }
    if (probe.kind === 'dir') {
      const found = await stat(probe.path)
      if (!found?.isDirectory) return { kind: 'dir', exists: false }
      const base = probe.path.replace(/\/$/, '')
      const entries = await Promise.all(
        (await fs.readdir(probe.path)).map(async (name): Promise<DirEntry> => {
          const entry = await fs.stat(`${base}/${name}`)
          return {
            name,
            type: entry.isFile ? 'file' : entry.isDirectory ? 'dir' : 'other',
            size: entry.size,
            inode: entry.identity ?? `${base}/${name}`,
          }
        })
      )
      return { kind: 'dir', exists: true, entries }
    }
    throw new Error(`the simulated shell can't answer a ${probe.kind} probe`)
  }

  const probe = async (probes: Readonly<Record<string, Probe>>): Promise<Observed> =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(probes).map(async ([name, p]) => [name, await answer(p)] as const)
      )
    )

  const runLine = async (target: TerminalLike, line: string) => {
    const result = await exec(line).catch(errorResult)
    const output = result.stdout + result.stderr
    target.write(toTerminal(result.stdout) + toTerminal(result.stderr))
    if (output && !output.endsWith('\n')) target.write('\r\n')
    await onCommand?.()
  }

  const attach = (target: TerminalLike) => {
    subscription?.dispose()
    term = target
    const lineEditor = createLineEditor({
      write: (text) => target.write(text),
      columns: () => target.cols,
      prompt: () => `\x1b[1;32muser@inkwell\x1b[0m:\x1b[1;34m${shortCwd()}\x1b[0m$ `,
      run: (line) => runLine(target, line),
    })
    editor = lineEditor
    subscription = target.onData((data) => lineEditor.input(data))
    lineEditor.showPrompt()
  }

  const destroy = () => {
    subscription?.dispose()
    subscription = undefined
    editor = undefined
    term = undefined
    bash = undefined
  }

  return {
    start,
    reset,
    probe,
    attach,
    suggest: (comment, command) => editor?.suggest(comment, command),
    destroy,
    exec,
    cwd,
  }
}
