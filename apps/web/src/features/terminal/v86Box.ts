import { V86 } from 'v86'

import BOX from '../../../../../images/linux/box.json'
import { AGENT_PORT, TERMINAL_PORT, type LinuxBox } from './linuxRuntime'

const OUTPUT = {
  [TERMINAL_PORT]: 'serial0-output-byte',
  [AGENT_PORT]: 'serial1-output-byte',
} as const

export function bootV86(wasmPath: string, snapshot: ArrayBuffer): Promise<LinuxBox> {
  const emulator = new V86({
    wasm_path: wasmPath,
    memory_size: BOX.memoryBytes,
    vga_memory_size: BOX.vgaMemoryBytes,
    initial_state: { buffer: snapshot },
    uart1: true,
    autostart: true,
    disable_keyboard: true,
    disable_mouse: true,
    disable_speaker: true,
  })
  const box: LinuxBox = {
    onOutput: (port, listener) => emulator.add_listener(OUTPUT[port], listener),
    send: (port, bytes) => emulator.serial_send_bytes(port, bytes),
    restore: (state) => emulator.restore_state(state),
    destroy: () => emulator.destroy(),
  }
  return new Promise((resolve) => emulator.add_listener('emulator-ready', () => resolve(box)))
}
