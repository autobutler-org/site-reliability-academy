import { Terminal } from '@xterm/xterm'
import { useCallback, useEffect, useRef, useState } from 'react'

import { nextSuggestion, type Mission, type Observed, type Seeded } from '@sra/engine/terminal'
import { createShellRuntime, type ShellRuntime } from './shellRuntime'

const TERMINAL_OPTIONS = {
  convertEol: true,
  screenReaderMode: true,
  rows: 16,
  fontSize: 14,
  cursorBlink: true,
  theme: { background: '#1e1e1e' },
} as const

export function useShellMission(mission: Mission, seeded: Seeded) {
  const container = useRef<HTMLDivElement>(null)
  const runtime = useRef<ShellRuntime | undefined>(undefined)
  const term = useRef<Terminal | undefined>(undefined)
  const [observed, setObserved] = useState<Observed>()
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set())

  const check = useCallback(async () => {
    const current = runtime.current
    if (!current) return undefined
    const result = await current.probe(mission.probes(seeded))
    if (runtime.current !== current) return undefined
    setObserved(result)
    return result
  }, [mission, seeded])

  useEffect(() => {
    const terminal = new Terminal(TERMINAL_OPTIONS)
    const shell = createShellRuntime(async () => void (await check()))
    runtime.current = shell
    term.current = terminal
    if (container.current) terminal.open(container.current)
    void shell.start(seeded).then(() => {
      if (runtime.current !== shell) return
      shell.attach(terminal)
      return check()
    })
    return () => {
      runtime.current = undefined
      term.current = undefined
      shell.destroy()
      terminal.dispose()
    }
  }, [seeded, check])

  const showMe = (): boolean => {
    const suggestion = observed && nextSuggestion(mission, seeded, observed, shown)
    if (!suggestion || !runtime.current) return false
    setShown(new Set([...shown, suggestion.key]))
    runtime.current.suggest(suggestion.comment, suggestion.command)
    term.current?.focus()
    return true
  }

  const reset = async () => {
    await runtime.current?.reset()
    setShown(new Set())
    await check()
    term.current?.focus()
  }

  return { container, observed, check, showMe, reset }
}
