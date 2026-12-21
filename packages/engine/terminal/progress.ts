export interface MissionRecord {
  readonly seed: number
  readonly solved: boolean
  readonly hintsUsed: number
}

export interface MissionsState {
  readonly ids: readonly string[]
  readonly current: number
  readonly records: Readonly<Record<string, MissionRecord>>
}

export type MissionsEvent =
  | { readonly type: 'select'; readonly index: number }
  | { readonly type: 'hint' }
  | { readonly type: 'solved' }
  | { readonly type: 'newBox'; readonly seed: number }

export const startMissions = (
  ids: readonly string[],
  seedFor: (id: string) => number
): MissionsState => ({
  ids,
  current: 0,
  records: Object.fromEntries(
    ids.map((id) => [id, { seed: seedFor(id), solved: false, hintsUsed: 0 }])
  ),
})

export function reduceMissions(state: MissionsState, event: MissionsEvent): MissionsState {
  const id = state.ids[state.current]
  const record = state.records[id]
  const update = (change: Partial<MissionRecord>): MissionsState => ({
    ...state,
    records: { ...state.records, [id]: { ...record, ...change } },
  })
  switch (event.type) {
    case 'select':
      return event.index >= 0 && event.index < state.ids.length
        ? { ...state, current: event.index }
        : state
    case 'hint':
      return update({ hintsUsed: record.hintsUsed + 1 })
    case 'solved':
      return record.solved ? state : update({ solved: true })
    case 'newBox':
      return update({ seed: event.seed })
    default: {
      const unhandled: never = event
      return unhandled
    }
  }
}
