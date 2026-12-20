// eslint-disable-next-line no-control-regex -- terminal escape sequences start with ESC
const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g
// eslint-disable-next-line no-control-regex -- terminal escape sequences start with ESC
const KEY_SEQUENCE = /^\x1b(\[[0-9;]*[A-Za-z~]|O[A-Za-z])/

const visibleLength = (text: string) => text.replace(ANSI, '').length

const DIM = '\x1b[2m'
const RESET = '\x1b[0m'

export interface LineEditorOptions {
  readonly write: (text: string) => void
  readonly columns: () => number
  readonly prompt: () => string
  readonly run: (line: string) => Promise<void>
}

export interface LineEditor {
  readonly showPrompt: () => void
  readonly suggest: (comment: string, command: string) => void
  readonly input: (data: string) => void
}

export function createLineEditor({ write, columns, prompt, run }: LineEditorOptions): LineEditor {
  let line = ''
  let cursor = 0
  let cursorRow = 0
  let history: readonly string[] = []
  let historyIndex = 0
  let busy = false
  let queued = ''

  const clearDrawn = () => {
    if (cursorRow > 0) write(`\x1b[${cursorRow}A`)
    write('\r\x1b[J')
    cursorRow = 0
  }

  const draw = () => {
    const width = Math.max(1, columns())
    const text = prompt()
    const start = visibleLength(text)
    const end = start + line.length
    write(text + line)
    if (end > 0 && end % width === 0) write('\r\n')
    const target = start + cursor
    const up = Math.floor(end / width) - Math.floor(target / width)
    if (up > 0) write(`\x1b[${up}A`)
    write('\r')
    if (target % width > 0) write(`\x1b[${target % width}C`)
    cursorRow = Math.floor(target / width)
  }

  const edit = (nextLine: string, nextCursor: number) => {
    clearDrawn()
    line = nextLine
    cursor = nextCursor
    draw()
  }

  const showPrompt = () => {
    line = ''
    cursor = 0
    cursorRow = 0
    historyIndex = history.length
    write(prompt())
  }

  const recall = (step: number) => {
    const index = Math.min(history.length, Math.max(0, historyIndex + step))
    if (index === historyIndex) return
    historyIndex = index
    const text = history[index] ?? ''
    edit(text, text.length)
  }

  const enter = async () => {
    const entered = line
    if (cursor !== line.length) edit(line, line.length)
    write('\r\n')
    if (entered.trim()) {
      if (history.at(-1) !== entered) history = [...history, entered]
      busy = true
      try {
        await run(entered)
      } finally {
        busy = false
      }
    }
    showPrompt()
    const replay = queued
    queued = ''
    if (replay) input(replay)
  }

  const key = (pressed: string) => {
    switch (pressed) {
      case '\r':
      case '\n':
        return void enter()
      case '\x03':
        if (cursor !== line.length) edit(line, line.length)
        write('^C\r\n')
        return showPrompt()
      case '\x0c':
        write('\x1b[2J\x1b[H')
        cursorRow = 0
        return draw()
      case '\x7f':
      case '\b':
        if (cursor > 0) edit(line.slice(0, cursor - 1) + line.slice(cursor), cursor - 1)
        return
      case '\x1b[3~':
        return edit(line.slice(0, cursor) + line.slice(cursor + 1), cursor)
      case '\x1b[D':
        return edit(line, Math.max(0, cursor - 1))
      case '\x1b[C':
        return edit(line, Math.min(line.length, cursor + 1))
      case '\x1b[H':
      case '\x1bOH':
      case '\x01':
        return edit(line, 0)
      case '\x1b[F':
      case '\x1bOF':
      case '\x05':
        return edit(line, line.length)
      case '\x15':
        return edit(line.slice(cursor), 0)
      case '\x1b[A':
        return recall(-1)
      case '\x1b[B':
        return recall(1)
    }
    if (pressed.length === 1 && pressed >= ' ') {
      edit(line.slice(0, cursor) + pressed + line.slice(cursor), cursor + 1)
    }
  }

  const input = (data: string) => {
    let rest = data
    while (rest) {
      if (busy) {
        queued += rest
        return
      }
      const pressed = KEY_SEQUENCE.exec(rest)?.[0] ?? rest[0]
      key(pressed)
      rest = rest.slice(pressed.length)
    }
  }

  const suggest = (comment: string, command: string) => {
    if (busy) return
    clearDrawn()
    write(`${DIM}# ${comment}${RESET}\r\n`)
    line = command
    cursor = command.length
    draw()
  }

  return { showPrompt, suggest, input }
}
