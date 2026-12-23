import type { PlacementCheck } from './types'

export const LESSON_SEEDS = 2 ** 31

export const lessonSeed = (draw: number): number => Math.floor(draw * LESSON_SEEDS)

export const placementSeed = (draw: number): number => LESSON_SEEDS + lessonSeed(draw)

export function placementItems(check: PlacementCheck): readonly string[] {
  switch (check.tool) {
    case 'terminal':
      return check.missions
    case 'path':
      return check.scenarios
    default:
      return check satisfies never
  }
}
