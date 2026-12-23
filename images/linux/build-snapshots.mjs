#!/usr/bin/env node

// Boots the mission box under v86 and saves one snapshot per mission.
//
//   node images/linux/build-snapshots.mjs <build directory>
//
// The build directory holds vmlinuz and initramfs.gz (from the Dockerfile) and the two BIOS files.
// Each mission's `setup` step runs on a fresh restore of the booted box, so one mission's files
// and processes never reach another's snapshot. The snapshots land in <build directory>/snapshots
// with a sizes.json beside them.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdCompressSync, constants } from 'node:zlib'

import { V86 } from 'v86'

const BOOT_TIMEOUT_MS = 180_000
const SETUP_TIMEOUT_MS = 120_000

const build = process.argv[2]
if (!build) {
  console.error('Usage: build-snapshots.mjs <build directory>')
  process.exit(2)
}
const here = dirname(fileURLToPath(import.meta.url))
// box.json is shared with the runtime that restores these snapshots (apps/web/src/features/terminal):
// v86 only restores a state into a machine built with the same options.
const box = JSON.parse(readFileSync(join(here, 'box.json'), 'utf8'))
const missions = readdirSync(join(here, 'rootfs/opt/sra/missions')).sort()
const image = (name) => ({ buffer: readFileSync(join(build, name)).buffer })

const emulator = new V86({
  wasm_path: createRequire(import.meta.url).resolve('v86/build/v86.wasm'),
  memory_size: box.memoryBytes,
  vga_memory_size: box.vgaMemoryBytes,
  bios: image('seabios.bin'),
  vga_bios: image('vgabios.bin'),
  bzimage: image('vmlinuz'),
  initrd: image('initramfs.gz'),
  // init_on_free zeroes memory the kernel frees, so the unpacked initramfs archive and exited
  // processes don't stay in the snapshot as noise that won't compress.
  cmdline: box.cmdline,
  uart1: true,
  autostart: true,
  disable_speaker: true,
})

let agentOutput = ''
let onLine = () => {}
emulator.add_listener('serial1-output-byte', (byte) => {
  agentOutput += String.fromCharCode(byte)
  if (byte === 10) onLine()
})

const agentSays = (pattern, timeoutMs) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(new Error(`no ${pattern} from the agent; it last said: ${agentOutput.slice(-400)}`)),
      timeoutMs
    )
    onLine = () => {
      const match = pattern.exec(agentOutput)
      if (!match) return
      clearTimeout(timer)
      onLine = () => {}
      resolve(match)
    }
    onLine()
  })

let requests = 0
async function run(command) {
  const id = `b${++requests}`
  agentOutput = ''
  emulator.serial_send_bytes(1, new TextEncoder().encode(`${id} run ${command}\n`))
  const [, code] = await agentSays(new RegExp(`^${id} END (\\d+)\\r?$`, 'm'), SETUP_TIMEOUT_MS)
  if (code !== '0') throw new Error(`\`${command}\` exited ${code} in the box:\n${agentOutput}`)
}

const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

await agentSays(/^- READY\r?$/m, BOOT_TIMEOUT_MS)
await run('sleep 2')
const booted = await emulator.save_state()

mkdirSync(join(build, 'snapshots'), { recursive: true })
const sizes = {}
for (const mission of missions) {
  await emulator.restore_state(booted)
  await run(`/opt/sra/missions/${mission} setup`)
  await run('sleep 1')
  const state = Buffer.from(await emulator.save_state())
  const compressed = zstdCompressSync(state, {
    params: { [constants.ZSTD_c_compressionLevel]: 19 },
  })
  writeFileSync(join(build, 'snapshots', `${mission}.bin.zst`), compressed)
  sizes[mission] = { bytes: compressed.length, uncompressedBytes: state.length }
  console.log(
    `${mission}: ${megabytes(compressed.length)} (${megabytes(state.length)} before zstd)`
  )
}
writeFileSync(join(build, 'snapshots', 'sizes.json'), `${JSON.stringify(sizes, null, 2)}\n`)

await emulator.destroy()
process.exit(0)
