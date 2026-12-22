import type { Course, Lesson, SimulationTool } from './types'

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/

/**
 * Checks the course data for mistakes that would break navigation or progress. Returns a list of
 * problems; empty means valid. Run as a test (`course.test.ts`), so a bad edit fails CI.
 *
 * `chapterIds` are the game's chapter IDs (`src/content/chapters`), `scenarioIds` each simulation
 * tool's registry (`@sra/engine/decision/scenarios`, `@sra/engine/netpath/scenarios`,
 * `@sra/engine/slo/scenarios`, `@sra/engine/journeys/scenarios`,
 * `@sra/engine/postmortem/scenarios`, `@sra/engine/engagement/scenarios`,
 * `@sra/engine/aisummary/scenarios`) and `missionIds` the terminal missions' (`@sra/engine/terminal/missions`), passed in so this stays a pure function of its
 * inputs.
 */
function scenarioListFor(
  tool: SimulationTool,
  scenarioIds: Readonly<Record<SimulationTool, readonly string[]>>
): readonly string[] {
  switch (tool) {
    case 'decision':
      return scenarioIds.decision
    case 'path':
      return scenarioIds.path
    case 'slo':
      return scenarioIds.slo
    case 'journeys':
      return scenarioIds.journeys
    case 'postmortem':
      return scenarioIds.postmortem
    case 'engagement':
      return scenarioIds.engagement
    case 'aisummary':
      return scenarioIds.aisummary
    default:
      return tool satisfies never
  }
}

export function validateCourse(
  course: Course,
  chapterIds: readonly string[],
  scenarioIds: Readonly<Record<SimulationTool, readonly string[]>>,
  missionIds: readonly string[]
): string[] {
  const problems: string[] = []
  const lessonsById = new Map<string, Lesson>()
  const otherIds = new Map<string, string>()
  const knownChapters = new Set(chapterIds)
  const knownMissions = new Set(missionIds)

  const claim = (id: string, what: string) => {
    if (!KEBAB.test(id)) problems.push(`${what} id "${id}" is not kebab-case`)
    const previous = otherIds.get(id)
    if (previous) problems.push(`${what} id "${id}" is already used by a ${previous}`)
    else otherIds.set(id, what)
  }

  for (const track of course.tracks) {
    claim(track.id, 'track')
    for (const phase of track.phases) {
      claim(phase.id, 'phase')
      for (const unit of phase.units) {
        claim(unit.id, 'unit')
        for (const lesson of unit.lessons) {
          const seen = lessonsById.get(lesson.id)
          if (seen) {
            // Sharing a lesson between tracks is fine, but only the same lesson, by reference.
            if (seen !== lesson) problems.push(`lesson id "${lesson.id}" is used by two lessons`)
            continue
          }
          lessonsById.set(lesson.id, lesson)
          claim(lesson.id, 'lesson')

          const checkIds = new Set<string>()
          for (const item of lesson.check) {
            if (!KEBAB.test(item.id)) {
              problems.push(`check item "${item.id}" in "${lesson.id}" is not kebab-case`)
            }
            if (checkIds.has(item.id)) {
              problems.push(`check item "${item.id}" appears twice in "${lesson.id}"`)
            }
            checkIds.add(item.id)
          }

          const listed =
            lesson.do.kind === 'game'
              ? { ids: lesson.do.chapters, known: knownChapters, what: 'chapter' }
              : lesson.do.kind === 'terminal'
                ? { ids: lesson.do.missions, known: knownMissions, what: 'mission' }
                : undefined
          if (listed) {
            if (listed.ids.length === 0)
              problems.push(`lesson "${lesson.id}" lists no ${listed.what}s`)
            for (const id of listed.ids) {
              if (!listed.known.has(id)) {
                problems.push(`lesson "${lesson.id}" refers to unknown ${listed.what} "${id}"`)
              }
            }
          }
          if (
            lesson.do.kind === 'simulation' &&
            !scenarioListFor(lesson.do.tool, scenarioIds).includes(lesson.do.scenario)
          ) {
            problems.push(
              `lesson "${lesson.id}" refers to unknown ${lesson.do.tool} scenario "${lesson.do.scenario}"`
            )
          }
        }
      }
    }
  }

  return problems
}
