import { defineCommand, type CommandContext } from 'just-bash'

type Mode = 'compress' | 'decompress'

async function transform(bytes: Uint8Array, mode: Mode): Promise<Uint8Array> {
  const stream =
    mode === 'compress' ? new CompressionStream('gzip') : new DecompressionStream('gzip')
  // Blob's types want an ArrayBuffer-backed view; file and stdin bytes always are
  const body = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(body).arrayBuffer())
}

const fromLatin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const toLatin1 = (bytes: Uint8Array) => {
  let out = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    out += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return out
}

async function run(
  name: string,
  defaults: { mode: Mode; stdout: boolean },
  args: string[],
  ctx: CommandContext
) {
  let { mode, stdout } = defaults
  let keep = false
  const files: string[] = []
  for (const arg of args) {
    if (arg === '--stdout' || arg === '--to-stdout') stdout = true
    else if (arg === '--decompress') mode = 'decompress'
    else if (arg === '--keep') keep = true
    else if (arg === '--force') continue
    // cspell:disable-next-line
    else if (/^-[cdkf1-9]+$/.test(arg)) {
      if (arg.includes('c')) stdout = true
      if (arg.includes('d')) mode = 'decompress'
      if (arg.includes('k')) keep = true
    } else if (arg.startsWith('-') && arg !== '-') {
      return { stdout: '', stderr: `${name}: invalid option -- '${arg}'\n`, exitCode: 1 }
    } else files.push(arg)
  }

  const fail = (message: string) => `${name}: ${message}\n`
  const output: Uint8Array[] = []
  let stderr = ''

  const convert = async (bytes: Uint8Array, label: string) => {
    try {
      return await transform(bytes, mode)
    } catch {
      stderr += fail(`${label}: not in gzip format`)
      return undefined
    }
  }

  if (files.length === 0 || (files.length === 1 && files[0] === '-')) {
    // just-bash's ByteString is a latin1 string; its converters aren't in the browser build
    const result = await convert(fromLatin1(ctx.stdin as unknown as string), 'stdin')
    if (result) output.push(result)
  }

  for (const file of files.filter((f) => f !== '-')) {
    const path = ctx.fs.resolvePath(ctx.cwd, file)
    if (!stdout && mode === 'decompress' && !file.endsWith('.gz')) {
      stderr += fail(`${file}: unknown suffix -- ignored`)
      continue
    }
    let bytes: Uint8Array
    try {
      bytes = await ctx.fs.readFileBuffer(path)
    } catch {
      stderr += fail(`${file}: No such file or directory`)
      continue
    }
    const result = await convert(bytes, file)
    if (!result) continue
    if (stdout) {
      output.push(result)
      continue
    }
    await ctx.fs.writeFile(mode === 'compress' ? `${path}.gz` : path.slice(0, -3), result)
    if (!keep) await ctx.fs.rm(path)
  }

  const joined = new Uint8Array(output.reduce((n, part) => n + part.length, 0))
  output.reduce((offset, part) => (joined.set(part, offset), offset + part.length), 0)
  return {
    stdout: toLatin1(joined),
    stdoutKind: 'bytes' as const,
    stderr,
    exitCode: stderr ? 1 : 0,
  }
}

export const gzipCommands = [
  defineCommand('gzip', (args, ctx) => run('gzip', { mode: 'compress', stdout: false }, args, ctx)),
  defineCommand('gunzip', (args, ctx) =>
    run('gunzip', { mode: 'decompress', stdout: false }, args, ctx)
  ),
  defineCommand('zcat', (args, ctx) =>
    run('zcat', { mode: 'decompress', stdout: true }, args, ctx)
  ),
]
