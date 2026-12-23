import { placementItems } from './placement'
import type { Course, Lesson, SimulationTool, Unit } from './types'
import type { VideoManifest } from './videos'

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/

/**
 * Checks the course data for mistakes that would break navigation or progress. Returns a list of
 * problems; empty means valid. Run as a test (`course.test.ts`), so a bad edit fails CI.
 *
 * `chapterIds` are the game's chapter IDs (`src/content/chapters`), `scenarioIds` each simulation
 * tool's registry (`@sra/engine/decision/scenarios`, `@sra/engine/netpath/scenarios`,
 * `@sra/engine/slo/scenarios`, `@sra/engine/journeys/scenarios`,
 * `@sra/engine/postmortem/scenarios`, `@sra/engine/engagement/scenarios`,
 * `@sra/engine/aisummary/scenarios`, `@sra/engine/wheel/scenarios`,
 * `@sra/engine/burnrate/scenarios`, `@sra/engine/replicas/scenarios`,
 * `@sra/engine/capacity/scenarios`), `missionIds` the terminal missions' (`@sra/engine/terminal/missions`) and `pathScenarioIds` the scenarios in each path set, passed in so this stays a pure function of its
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
    case 'wheel':
      return scenarioIds.wheel
    case 'burnrate':
      return scenarioIds.burnrate
    case 'replicas':
      return scenarioIds.replicas
    case 'capacity':
      return scenarioIds.capacity
    default:
      return tool satisfies never
  }
}

function placementProblems(
  unit: Unit,
  knownMissions: ReadonlySet<string>,
  pathScenarioIds: Readonly<Record<string, readonly string[]>>
): readonly string[] {
  const check = unit.placement
  if (!check) return []
  const what = `placement check for "${unit.id}"`
  const ids = placementItems(check)
  const shared = [
    ...(unit.lessons.length ? [] : [`${what} has no lesson to place out of`]),
    ...(ids.length ? [] : [`${what} lists nothing to play`]),
    ...ids
      .filter((id, index) => ids.indexOf(id) !== index)
      .map((id) => `${what} lists "${id}" twice`),
    ...(Number.isInteger(check.pass) && check.pass >= 1 && check.pass <= ids.length
      ? []
      : [`${what} asks for ${check.pass} passes out of ${ids.length}`]),
  ]
  switch (check.tool) {
    case 'terminal': {
      const taught = unit.lessons.flatMap((lesson) =>
        lesson.do.kind === 'terminal' ? lesson.do.missions : []
      )
      return [
        ...shared,
        ...ids.flatMap((id) =>
          !knownMissions.has(id)
            ? [`${what} refers to unknown mission "${id}"`]
            : taught.includes(id)
              ? []
              : [`${what} uses mission "${id}", which no lesson in the unit plays`]
        ),
      ]
    }
    case 'path': {
      const scenarios = pathScenarioIds[check.set]
      if (!scenarios)
        return [...shared, `${what} refers to unknown path scenario set "${check.set}"`]
      const played = unit.lessons.some(
        (lesson) =>
          lesson.do.kind === 'simulation' &&
          lesson.do.tool === 'path' &&
          lesson.do.scenario === check.set
      )
      return [
        ...shared,
        ...(played
          ? []
          : [`${what} uses scenario set "${check.set}", which no lesson in the unit plays`]),
        ...ids
          .filter((id) => !scenarios.includes(id))
          .map((id) => `${what} refers to unknown path scenario "${check.set}/${id}"`),
      ]
    }
    default:
      return check satisfies never
  }
}

export function validateCourse(
  course: Course,
  chapterIds: readonly string[],
  scenarioIds: Readonly<Record<SimulationTool, readonly string[]>>,
  missionIds: readonly string[],
  pathScenarioIds: Readonly<Record<string, readonly string[]>>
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
        problems.push(...placementProblems(unit, knownMissions, pathScenarioIds))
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

export function validateVideos(course: Course, videos: VideoManifest): string[] {
  const lessonIds = new Set(
    course.tracks.flatMap((track) =>
      track.phases.flatMap((phase) =>
        phase.units.flatMap((unit) => unit.lessons.map((lesson) => lesson.id))
      )
    )
  )

  return Object.entries(videos).flatMap(([lessonId, video]) => {
    const what = `video for "${lessonId}"`
    return [
      ...(lessonIds.has(lessonId) ? [] : [`${what} does not match any lesson id`]),
      ...(video.src.trim() ? [] : [`${what} has no source`]),
      ...(video.captions.trim() ? [] : [`${what} has no captions`]),
      ...(video.transcript.trim() ? [] : [`${what} has no transcript`]),
      ...(Number.isFinite(video.duration) && video.duration > 0 ? [] : [`${what} has no duration`]),
      ...video.chapters.flatMap((chapter, index) => {
        const name = `chapter "${chapter.title}" in the ${what}`
        const previous = video.chapters[index - 1]
        return [
          ...(chapter.title.trim() ? [] : [`chapter ${index + 1} in the ${what} has no title`]),
          ...(Number.isFinite(chapter.start) && chapter.start >= 0
            ? []
            : [`${name} starts before the video does`]),
          ...(previous && chapter.start <= previous.start ? [`${name} is out of order`] : []),
          ...(chapter.start >= video.duration ? [`${name} starts past the end of the video`] : []),
        ]
      }),
    ]
  })
}
