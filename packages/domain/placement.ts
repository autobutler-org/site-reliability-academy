import { assertNever } from './exhaustive'

export type PlacementItem = { readonly id: string; readonly seed: number }

type Tally = {
  readonly items: readonly PlacementItem[]
  readonly needed: number
  readonly passed: number
}

export type PlacementRun =
  | { readonly status: 'idle' }
  | (Tally & { readonly status: 'playing'; readonly current: number })
  | (Tally & { readonly status: 'passed' })
  | (Tally & { readonly status: 'failed' })

export type PlacementEvent =
  | {
      readonly type: 'started'
      readonly items: readonly PlacementItem[]
      readonly needed: number
    }
  | { readonly type: 'answered'; readonly passed: boolean }

export const IDLE_PLACEMENT: PlacementRun = { status: 'idle' }

const answered = (
  run: Extract<PlacementRun, { readonly status: 'playing' }>,
  correct: boolean
): PlacementRun => {
  const { items, needed } = run
  const passed = run.passed + (correct ? 1 : 0)
  const current = run.current + 1
  if (passed >= needed) return { status: 'passed', items, needed, passed }
  if (passed + items.length - current < needed) return { status: 'failed', items, needed, passed }
  return { status: 'playing', items, needed, passed, current }
}

export const reducePlacement = (run: PlacementRun, event: PlacementEvent): PlacementRun => {
  switch (event.type) {
    case 'started':
      return run.status === 'idle'
        ? { status: 'playing', items: event.items, needed: event.needed, passed: 0, current: 0 }
        : run
    case 'answered':
      return run.status === 'playing' ? answered(run, event.passed) : run
    default:
      return assertNever(event)
  }
}
