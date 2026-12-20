import { seededFiles } from '../seeding'
import type { Mission, Observed, ProbeResult, Seeded } from '../types'

export function observeFiles(
  mission: Mission,
  seeded: Seeded,
  files: Readonly<Record<string, string>>
): Observed {
  const answer = (path: string): ProbeResult => {
    const content = files[path]
    return content === undefined
      ? { kind: 'file', exists: false }
      : { kind: 'file', exists: true, size: content.length, inode: path, mode: 0o644, content }
  }
  return Object.fromEntries(
    Object.entries(mission.probes(seeded)).map(([name, probe]) => {
      if (probe.kind !== 'file') throw new Error(`fixture can't answer a ${probe.kind} probe`)
      return [name, answer(probe.path)]
    })
  )
}

export const filesOf = (seeded: Seeded): Record<string, string> => ({ ...seededFiles(seeded) })
