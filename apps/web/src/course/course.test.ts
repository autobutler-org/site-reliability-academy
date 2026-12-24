import { describe, expect, it } from 'vitest'

import { AGENT_ACTION_IDS, MISTAKE_KINDS } from '@sra/engine/aisummary'
import { AI_SUMMARY_SCENARIOS, findAiSummaryScenario } from '@sra/engine/aisummary/scenarios'
import { NOISE_REASONS } from '@sra/engine/burnrate'
import {
  BURN_RATE_SCENARIO_SETS,
  BURN_RATE_SCENARIOS,
  findBurnRateScenario,
  findBurnRateScenarioSet,
} from '@sra/engine/burnrate/scenarios'
import { MISTAKE_KINDS as CAPACITY_MISTAKE_KINDS, QUANTITY_IDS } from '@sra/engine/capacity'
import {
  CAPACITY_EXERCISES,
  CAPACITY_WORKSHOPS,
  findCapacityExercise,
  findCapacityWorkshop,
} from '@sra/engine/capacity/scenarios'
import { DECISION_TYPES } from '@sra/engine/decision'
import { findScenario, SCENARIOS } from '@sra/engine/decision/scenarios'
import {
  DOSSIER_SECTION_IDS,
  ENGAGEMENT_MODELS,
  HARMFUL_TRAPS,
  LAUNCH_DECISIONS,
  SRE_ENGAGEMENT_MODELS,
} from '@sra/engine/engagement'
import {
  ENGAGEMENT_SCENARIOS,
  findEngagementScenario,
  findWiderJobScenario,
  WIDER_JOB_SCENARIOS,
} from '@sra/engine/engagement/scenarios'
import { CANDIDATE_FLAWS, MEASURING_POINTS, SLI_BASES, SLI_TYPES } from '@sra/engine/journeys'
import {
  findJourneyScenario,
  findSliSpecScenario,
  JOURNEY_SCENARIOS,
  SLI_SPEC_SCENARIOS,
} from '@sra/engine/journeys/scenarios'
import { findPathSet, PATH_SETS } from '@sra/engine/netpath/scenarios'
import { ACTION_FLAWS, FACTOR_TRAPS, REWRITE_FLAWS } from '@sra/engine/postmortem'
import {
  findPostmortemReviewScenario,
  findPostmortemScenario,
  POSTMORTEM_REVIEW_SCENARIOS,
  POSTMORTEM_SCENARIOS,
} from '@sra/engine/postmortem/scenarios'
import { OUTCOME_LABELS } from '@sra/engine/replicas'
import { FAILURE_SCENARIO_SETS, findFailureScenarioSet } from '@sra/engine/replicas/scenarios'
import { findSloScenario, SLO_SCENARIOS } from '@sra/engine/slo/scenarios'
import { findMission, MISSIONS } from '@sra/engine/terminal/missions'
import { findWheelScenario, WHEEL_SCENARIOS } from '@sra/engine/wheel/scenarios'
import { CHAPTERS } from '../content/chapters'
import { EVERYONE_LESSONS } from './lessons/everyone'
import { PHASE_1_LESSONS } from './lessons/phase1'
import { PHASE_2_LESSONS } from './lessons/phase2'
import { PHASE_3_LESSONS } from './lessons/phase3'
import { PHASE_4_LESSONS } from './lessons/phase4'
import { PHASE_6_LESSONS } from './lessons/phase6'
import {
  COURSE,
  findLesson,
  findTrack,
  findUnit,
  LESSON_SEEDS,
  lessonSeed,
  lessonsOf,
  neighbors,
  placementFor,
  placementItems,
  placementSeed,
  placementsOf,
  validateCourse,
  validateVideos,
  VIDEOS,
  type Course,
  type Lesson,
  type LessonVideo,
  type PlacementCheck,
} from '.'

const CHAPTER_IDS = CHAPTERS.map((chapter) => chapter.id)
const SCENARIO_IDS = {
  decision: SCENARIOS.map((scenario) => scenario.id),
  path: PATH_SETS.map((set) => set.id),
  slo: SLO_SCENARIOS.map((scenario) => scenario.id),
  journeys: [...JOURNEY_SCENARIOS, ...SLI_SPEC_SCENARIOS].map((scenario) => scenario.id),
  postmortem: [...POSTMORTEM_SCENARIOS, ...POSTMORTEM_REVIEW_SCENARIOS].map(
    (scenario) => scenario.id
  ),
  engagement: [...ENGAGEMENT_SCENARIOS, ...WIDER_JOB_SCENARIOS].map((scenario) => scenario.id),
  aisummary: AI_SUMMARY_SCENARIOS.map((scenario) => scenario.id),
  wheel: WHEEL_SCENARIOS.map((scenario) => scenario.id),
  burnrate: [...BURN_RATE_SCENARIOS, ...BURN_RATE_SCENARIO_SETS].map((item) => item.id),
  replicas: FAILURE_SCENARIO_SETS.map((set) => set.id),
  capacity: [...CAPACITY_WORKSHOPS, ...CAPACITY_EXERCISES].map((item) => item.id),
}
const MISSION_IDS = MISSIONS.map((mission) => mission.id)
const PATH_SCENARIO_IDS = Object.fromEntries(
  PATH_SETS.map((set) => [set.id, set.scenarios.map((scenario) => scenario.id)])
)

function lesson(id: string, extra: Partial<Lesson> = {}): Lesson {
  return { id, title: id, summary: '', do: { kind: 'text', summary: '' }, check: [], ...extra }
}

/** A copy of the course with `extra` appended to the first Practitioner unit with no lessons. */
function withLesson(extra: Lesson): { course: Course; unitId: string; previousId?: string } {
  const course: Course = structuredClone(COURSE)
  const units = course.tracks[0].phases.flatMap((phase) => phase.units)
  const index = units.findIndex((u) => !u.lessons.length)
  const previousId = units
    .slice(0, index)
    .flatMap((u) => u.lessons)
    .at(-1)?.id
  units[index].lessons.push(extra)
  return { course, unitId: units[index].id, previousId }
}

describe('the course data', () => {
  it('is valid', () => {
    expect(
      validateCourse(COURSE, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toEqual([])
  })

  it('has both tracks with every phase, week and module from the spec', () => {
    const practitioner = findTrack(COURSE, 'practitioner')!
    expect(practitioner.phases).toHaveLength(6)
    const weeks = practitioner.phases.flatMap((phase) => phase.units).map((unit) => unit.number)
    expect(weeks).toEqual(Array.from({ length: 28 }, (_, i) => i + 1))

    const everyone = findTrack(COURSE, 'everyone')!
    const modules = everyone.phases.flatMap((phase) => phase.units)
    expect(modules.filter((unit) => unit.kind === 'module').map((unit) => unit.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ])
    expect(modules.some((unit) => unit.kind === 'capstone')).toBe(true)
  })

  it('shares Phase 1 with module 1 by reference, not by copy', () => {
    const [practitioner, everyone] = COURSE.tracks
    const phase1 = practitioner.phases[0].units.flatMap((unit) => unit.lessons)
    const module1 = everyone.phases[0].units[0].lessons
    expect(module1).toEqual(phase1)
    expect(module1[0]).toBe(phase1[0])
    expect(placementsOf(COURSE, 'inkwell-boxes').map((p) => p.track.id)).toEqual([
      'practitioner',
      'everyone',
    ])
  })

  it('plays every game chapter exactly once across Phase 1', () => {
    const chapters = lessonsOf(COURSE.tracks[0]).flatMap((l) =>
      l.do.kind === 'game' ? l.do.chapters : []
    )
    expect([...chapters].sort()).toEqual([...CHAPTER_IDS].sort())
  })
})

describe('adding a lesson', () => {
  it('needs only data: the new lesson is found, placed and given neighbors', () => {
    const { course, unitId, previousId } = withLesson(lesson('a-brand-new-lesson'))
    expect(
      validateCourse(course, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toEqual([])
    expect(findLesson(course, 'a-brand-new-lesson')?.title).toBe('a-brand-new-lesson')
    const placement = placementFor(course, 'a-brand-new-lesson')!
    expect(placement.unit.id).toBe(unitId)
    expect(neighbors(placement.track, 'a-brand-new-lesson').previous?.id).toBe(previousId)
  })
})

describe('validateCourse', () => {
  it('rejects a duplicate lesson id', () => {
    const { course } = withLesson(lesson('inkwell-boxes'))
    expect(
      validateCourse(course, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson id "inkwell-boxes" is used by two lessons')
  })

  it('rejects a lesson id that collides with a unit id', () => {
    expect(
      validateCourse(
        withLesson(lesson('week-01')).course,
        CHAPTER_IDS,
        SCENARIO_IDS,
        MISSION_IDS,
        PATH_SCENARIO_IDS
      )
    ).toContain('lesson id "week-01" is already used by a unit')
  })

  it('rejects a dangling chapter reference', () => {
    const { course } = withLesson(
      lesson('missing-chapter', { do: { kind: 'game', chapters: ['99-nope'], summary: '' } })
    )
    expect(
      validateCourse(course, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "missing-chapter" refers to unknown chapter "99-nope"')
  })

  it('rejects a dangling scenario reference', () => {
    const { course } = withLesson(
      lesson('missing-scenario', {
        do: { kind: 'simulation', tool: 'decision', scenario: 'nope', summary: '' },
      })
    )
    expect(
      validateCourse(course, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "missing-scenario" refers to unknown decision scenario "nope"')
  })

  it('looks a simulation up in its own tool’s registry', () => {
    const wrongTool = withLesson(
      lesson('wrong-tool', {
        do: { kind: 'simulation', tool: 'path', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongTool, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-tool" refers to unknown path scenario "nines-half-year"')
    const wrongSlo = withLesson(
      lesson('wrong-slo', {
        do: { kind: 'simulation', tool: 'slo', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongSlo, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-slo" refers to unknown slo scenario "nines-half-year"')
    const wrongJourneys = withLesson(
      lesson('wrong-journeys', {
        do: { kind: 'simulation', tool: 'journeys', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongJourneys, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-journeys" refers to unknown journeys scenario "nines-half-year"')
    const wrongPostmortem = withLesson(
      lesson('wrong-postmortem', {
        do: { kind: 'simulation', tool: 'postmortem', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongPostmortem, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-postmortem" refers to unknown postmortem scenario "nines-half-year"')
    const wrongEngagement = withLesson(
      lesson('wrong-engagement', {
        do: { kind: 'simulation', tool: 'engagement', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongEngagement, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-engagement" refers to unknown engagement scenario "nines-half-year"')
    const wrongAiSummary = withLesson(
      lesson('wrong-aisummary', {
        do: { kind: 'simulation', tool: 'aisummary', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongAiSummary, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-aisummary" refers to unknown aisummary scenario "nines-half-year"')
    const wrongWheel = withLesson(
      lesson('wrong-wheel', {
        do: { kind: 'simulation', tool: 'wheel', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongWheel, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-wheel" refers to unknown wheel scenario "nines-half-year"')
    const wrongBurnRate = withLesson(
      lesson('wrong-burnrate', {
        do: { kind: 'simulation', tool: 'burnrate', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongBurnRate, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-burnrate" refers to unknown burnrate scenario "nines-half-year"')
    const wrongReplicas = withLesson(
      lesson('wrong-replicas', {
        do: { kind: 'simulation', tool: 'replicas', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongReplicas, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-replicas" refers to unknown replicas scenario "nines-half-year"')
    const wrongCapacity = withLesson(
      lesson('wrong-capacity', {
        do: { kind: 'simulation', tool: 'capacity', scenario: 'nines-half-year', summary: '' },
      })
    ).course
    expect(
      validateCourse(wrongCapacity, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "wrong-capacity" refers to unknown capacity scenario "nines-half-year"')
  })

  it('rejects a dangling mission reference, and a terminal lesson with no missions', () => {
    const { course } = withLesson(
      lesson('missing-mission', { do: { kind: 'terminal', missions: ['nope'], summary: '' } })
    )
    expect(
      validateCourse(course, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "missing-mission" refers to unknown mission "nope"')
    const empty = withLesson(
      lesson('no-missions', { do: { kind: 'terminal', missions: [], summary: '' } })
    ).course
    expect(
      validateCourse(empty, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
    ).toContain('lesson "no-missions" lists no missions')
  })

  it('rejects ids that are not kebab-case, and repeated check items', () => {
    const { course } = withLesson(
      lesson('Bad_Id', {
        check: [
          { id: 'one', text: 'One' },
          { id: 'one', text: 'Again' },
        ],
      })
    )
    const problems = validateCourse(
      course,
      CHAPTER_IDS,
      SCENARIO_IDS,
      MISSION_IDS,
      PATH_SCENARIO_IDS
    )
    expect(problems).toContain('lesson id "Bad_Id" is not kebab-case')
    expect(problems).toContain('check item "one" appears twice in "Bad_Id"')
  })
})

describe('Phase 1 reading (#21)', () => {
  const linksOn = (id: string) => findLesson(COURSE, id)?.reading?.map((item) => item.href) ?? []

  it('assigns SRE book chapter 1 in week 1 and chapter 3 in week 3', () => {
    expect(linksOn('inkwell-boxes')).toEqual(['https://sre.google/sre-book/introduction/'])
    expect(linksOn('inkwell-measure')).toEqual(['https://sre.google/sre-book/embracing-risk/'])
  })

  it('says why to read each one now', () => {
    for (const id of ['inkwell-boxes', 'inkwell-measure']) {
      expect(findLesson(COURSE, id)?.reading?.every((item) => item.note)).toBe(true)
    }
  })
})

describe('Phase 2 reading (#36)', () => {
  const linksOn = (unitId: string) =>
    findUnit(COURSE, unitId)?.reading?.map((item) => item.href) ?? []

  it('assigns School of SRE on weeks 5–7 and SRE book chapter 2 on week 8', () => {
    expect(linksOn('week-05')).toEqual([
      'https://linkedin.github.io/school-of-sre/level101/linux_basics/intro/',
      'https://linkedin.github.io/school-of-sre/level101/git/git-basics/',
    ])
    expect(linksOn('week-06')).toEqual([
      'https://linkedin.github.io/school-of-sre/level101/linux_networking/intro/',
    ])
    expect(linksOn('week-07')).toEqual([
      'https://linkedin.github.io/school-of-sre/level102/containerization_and_orchestration/intro/',
    ])
    expect(linksOn('week-08')).toEqual(['https://sre.google/sre-book/production-environment/'])
    expect(findUnit(COURSE, 'nope')).toBeUndefined()
  })

  it('says why to read each one now', () => {
    for (const id of ['week-05', 'week-06', 'week-07', 'week-08']) {
      expect(findUnit(COURSE, id)?.reading?.every((item) => item.note)).toBe(true)
    }
  })
})

describe('lesson checklists (#19, #24)', () => {
  const steps = new Set(
    CHAPTERS.flatMap((chapter) => chapter.steps.map((step) => `${chapter.id}/${step.id}`))
  )

  /** What a lesson's `from` may name: a step of a chapter it plays, or a card or the Keep of the
   * scenario it runs. */
  function sources(lesson: Lesson): Set<string> {
    if (lesson.do.kind === 'game') {
      const chapters = lesson.do.chapters
      return new Set([...steps].filter((step) => chapters.includes(step.split('/')[0])))
    }
    if (lesson.do.kind === 'simulation') {
      const { tool, scenario: scenarioId } = lesson.do
      switch (tool) {
        case 'path': {
          const set = findPathSet(scenarioId)!
          return new Set(
            [...set.scenarios.map((s) => s.id), 'keep'].map((part) => `${set.id}/${part}`)
          )
        }
        case 'decision': {
          const scenario = findScenario(scenarioId)!
          const moments = [
            ...DECISION_TYPES,
            ...(scenario.keep ? ['keep'] : []),
            ...(scenario.negotiation
              ? [...scenario.negotiation.nodes.map((node) => node.id), 'quarter']
              : []),
          ]
          return new Set(moments.map((moment) => `${scenario.id}/${moment}`))
        }
        case 'slo': {
          const scenario = findSloScenario(scenarioId)!
          const moments = [
            ...scenario.incidents.map((incident) => incident.id),
            ...scenario.slis,
            'target',
            'goal',
          ]
          return new Set(moments.map((moment) => `${scenario.id}/${moment}`))
        }
        case 'journeys': {
          const specs = findSliSpecScenario(scenarioId)
          if (specs) {
            const moments = [
              ...specs.journeys.flatMap((journey) => [
                journey.id,
                ...journey.failures.map((failure) => failure.id),
              ]),
              ...SLI_TYPES,
              ...SLI_BASES,
              ...MEASURING_POINTS,
              'goal',
            ]
            return new Set(moments.map((moment) => `${specs.id}/${moment}`))
          }
          const scenario = findJourneyScenario(scenarioId)!
          const moments = [
            ...scenario.journeys.map((journey) => journey.id),
            ...CANDIDATE_FLAWS,
            'ranking',
            'goal',
          ]
          return new Set(moments.map((moment) => `${scenario.id}/${moment}`))
        }
        case 'postmortem': {
          const review = findPostmortemReviewScenario(scenarioId)
          if (review) {
            const moments = [
              ...review.sentences.map((sentence) => sentence.id),
              ...REWRITE_FLAWS,
              ...review.factorCandidates.map((candidate) => candidate.id),
              ...FACTOR_TRAPS,
              ...review.actionItems.map((item) => item.id),
              ...ACTION_FLAWS,
              ...review.proposals.map((item) => item.id),
              ...review.exposures.map((exposure) => exposure.id),
              'marks',
              'rewrites',
              'factors',
              'action-items',
              'plan',
              'goal',
            ]
            return new Set(moments.map((moment) => `${review.id}/${moment}`))
          }
          const scenario = findPostmortemScenario(scenarioId)!
          const moments = [
            ...scenario.sentences.map((sentence) => sentence.id),
            ...REWRITE_FLAWS,
            ...scenario.backlog.map((item) => item.id),
            'marks',
            'rewrites',
            'roadmap',
            'goal',
          ]
          return new Set(moments.map((moment) => `${scenario.id}/${moment}`))
        }
        case 'engagement': {
          const widerJob = findWiderJobScenario(scenarioId)
          if (widerJob) {
            const moments = [
              ...widerJob.requests.map((request) => request.id),
              ...SRE_ENGAGEMENT_MODELS,
              ...DOSSIER_SECTION_IDS,
              ...widerJob.dossier.items.map((item) => item.id),
              ...LAUNCH_DECISIONS,
              'team-health',
              'readiness-review',
              'goal',
              'keep',
            ]
            return new Set(moments.map((moment) => `${widerJob.id}/${moment}`))
          }
          const scenario = findEngagementScenario(scenarioId)!
          const moments = [
            ...scenario.teams.map((team) => team.id),
            ...ENGAGEMENT_MODELS,
            ...HARMFUL_TRAPS,
            ...scenario.responseOptions.map((option) => option.id),
            'capacity',
            'toil',
            'health-report',
            'goal',
          ]
          return new Set(moments.map((moment) => `${scenario.id}/${moment}`))
        }
        case 'aisummary': {
          const scenario = findAiSummaryScenario(scenarioId)!
          const moments = [
            ...scenario.incidents.map((incident) => incident.id),
            ...MISTAKE_KINDS,
            'all-correct',
            ...AGENT_ACTION_IDS,
            ...scenario.replays.map((replay) => replay.id),
            'summaries',
            'policy',
            'goal',
          ]
          return new Set(moments.map((moment) => `${scenario.id}/${moment}`))
        }
        case 'wheel': {
          const scenario = findWheelScenario(scenarioId)!
          const moments = [
            ...scenario.roles,
            ...scenario.nodes.map((node) => node.id),
            ...scenario.nodes.flatMap((node) =>
              Object.values(node.byRole).flatMap((content) =>
                content?.kind === 'decision' ? content.choices.map((choice) => choice.id) : []
              )
            ),
            ...(scenario.events ?? []).map((event) => event.id),
            'goal',
          ]
          return new Set(moments.map((moment) => `${scenario.id}/${moment}`))
        }
        case 'burnrate': {
          const set = findBurnRateScenarioSet(scenarioId)
          if (set) {
            const moments = [
              ...set.steps.map((step) => step.id),
              ...set.steps.flatMap((step) =>
                step.scenario.incidents.map((incident) => incident.id)
              ),
              ...NOISE_REASONS,
              'goal',
              'keep',
            ]
            return new Set(moments.map((moment) => `${set.id}/${moment}`))
          }
          const scenario = findBurnRateScenario(scenarioId)!
          const moments = [
            ...scenario.incidents.map((incident) => incident.id),
            ...NOISE_REASONS,
            'goal',
            'keep',
          ]
          return new Set(moments.map((moment) => `${scenario.id}/${moment}`))
        }
        case 'replicas': {
          const set = findFailureScenarioSet(scenarioId)!
          const moments = [
            ...set.scenarios.map((scenario) => scenario.id),
            ...Object.keys(OUTCOME_LABELS),
            'goal',
          ]
          return new Set(moments.map((moment) => `${set.id}/${moment}`))
        }
        case 'capacity': {
          const workshop = findCapacityWorkshop(scenarioId)
          if (workshop) {
            const moments = [
              ...workshop.steps.map((step) => step.id),
              ...QUANTITY_IDS,
              ...CAPACITY_MISTAKE_KINDS,
              'goal',
              'keep',
            ]
            return new Set(moments.map((moment) => `${workshop.id}/${moment}`))
          }
          const exercise = findCapacityExercise(scenarioId)!
          const moments = [...QUANTITY_IDS, ...CAPACITY_MISTAKE_KINDS, 'goal', 'keep']
          return new Set(moments.map((moment) => `${exercise.id}/${moment}`))
        }
        default:
          return tool satisfies never
      }
    }
    if (lesson.do.kind === 'terminal') return new Set(lesson.do.missions.map((id) => `${id}/goal`))
    return new Set()
  }

  for (const lesson of [
    ...PHASE_1_LESSONS,
    ...PHASE_2_LESSONS,
    ...PHASE_3_LESSONS,
    ...PHASE_4_LESSONS,
    ...PHASE_6_LESSONS,
    ...EVERYONE_LESSONS,
  ]) {
    it(`${lesson.id} has four to six items, each traced to something it plays`, () => {
      expect(lesson.check.length).toBeGreaterThanOrEqual(4)
      expect(lesson.check.length).toBeLessThanOrEqual(6)
      const known = sources(lesson)
      for (const item of lesson.check) {
        expect(item.from, item.id).toBeDefined()
        expect(known.has(item.from ?? ''), `${item.id} → ${item.from}`).toBe(true)
      }
    })
  }

  it('asks why at least once a week, and never "Understand X"', () => {
    for (const lesson of [
      ...PHASE_1_LESSONS,
      ...PHASE_2_LESSONS,
      ...PHASE_3_LESSONS,
      ...PHASE_4_LESSONS,
      ...PHASE_6_LESSONS,
      ...EVERYONE_LESSONS,
    ]) {
      expect(
        lesson.check.some((item) => /\bwhy\b/i.test(item.text)),
        lesson.id
      ).toBe(true)
      expect(lesson.check.every((item) => !/^understand\b/i.test(item.text))).toBe(true)
    }
  })

  it('carries the culture thread in week 3: 100% is the wrong target', () => {
    for (const id of ['inkwell-measure', 'inkwell-nines']) {
      const lesson = PHASE_1_LESSONS.find((l) => l.id === id)
      expect(
        lesson?.check.some((item) => /\bwhy\b/i.test(item.text) && item.text.includes('100%')),
        id
      ).toBe(true)
    }
  })
})

describe('the nines game in week 3 (#18)', () => {
  it('follows the SLO chapter in both tracks and takes over the week 3 Keep', () => {
    for (const track of COURSE.tracks) {
      const ids = lessonsOf(track).map((l) => l.id)
      expect(ids.indexOf('inkwell-nines'), track.id).toBe(ids.indexOf('inkwell-measure') + 1)
    }
    expect(findLesson(COURSE, 'inkwell-measure')?.keep).toBeUndefined()
    expect(findLesson(COURSE, 'inkwell-nines')?.keep?.title).toBe('Your first SLO')
  })

  it('runs a scenario with an SLO choice, and plays no game chapters', () => {
    const lesson = findLesson(COURSE, 'inkwell-nines')!
    expect(lesson.do.kind).toBe('simulation')
    if (lesson.do.kind !== 'simulation') return
    expect(findScenario(lesson.do.scenario)?.keep).toBeDefined()
  })
})

describe('week 5 (#24)', () => {
  it('plays every simulated-shell mission exactly once, in the design note’s order', () => {
    const missions = lessonsOf(COURSE.tracks[0]).flatMap((l) =>
      l.do.kind === 'terminal' ? l.do.missions : []
    )
    expect(missions).toEqual([
      'config-hunt',
      'log-what-broke',
      'log-one-request',
      'config-bad-line',
    ])
    expect(placementFor(COURSE, 'linux-files-and-logs')?.unit.id).toBe('week-05')
    expect(placementsOf(COURSE, 'linux-files-and-logs')).toHaveLength(1)
  })

  it('carries a written brief with a linked public incident and no tool walkthrough (#35)', () => {
    const lesson = findLesson(COURSE, 'linux-files-and-logs')!
    for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
      expect(lesson.brief).toContain(heading)
    }
    expect(lesson.brief).toContain('https://aws.amazon.com/message/11201/')
    expect(lesson.brief).not.toMatch(/\b(grep|zcat|sed|awk|kubectl)\b/i)
  })
})

describe('week 6 (#29)', () => {
  const lesson = findLesson(COURSE, 'follow-the-packet')!

  it('is one Practitioner lesson that plays the path scenario set', () => {
    expect(placementFor(COURSE, 'follow-the-packet')?.unit.id).toBe('week-06')
    expect(placementsOf(COURSE, 'follow-the-packet')).toHaveLength(1)
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'path',
      scenario: 'follow-the-packet',
    })
    expect(findPathSet('follow-the-packet')?.scenarios).toHaveLength(10)
  })

  it('carries the tool walkthroughs in its own text', () => {
    for (const tool of ['dig', 'curl -v', 'openssl s_client']) {
      expect(lesson.notes).toContain(`\`${tool}\``)
    }
  })

  it('carries a written brief with a linked public incident and no tool walkthrough (#35)', () => {
    for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
      expect(lesson.brief).toContain(heading)
    }
    expect(lesson.brief).toContain(
      'https://blog.cloudflare.com/cloudflare-1-1-1-1-incident-on-july-14-2025/'
    )
    expect(lesson.brief).not.toMatch(/\b(dig|curl|openssl|kubectl)\b/i)
  })

  it('keeps a request-path diagram, scored against the rubric’s nine checks', () => {
    expect(lesson.keep?.title).toBe('A request-path diagram')
    expect(lesson.keep?.rubric?.map((item) => item.id)).toEqual([
      'every-hop',
      'protocol-port',
      'tls-ends',
      'timeouts',
      'health-check',
      'shared-by',
      'failure-per-hop',
      'how-to-look',
      'one-request-traced',
    ])
  })
})

describe('week 11 (#9)', () => {
  const specs = findLesson(COURSE, 'slis-from-user-journeys')!
  const target = findLesson(COURSE, 'sli-to-slo-target')!

  it('is two Practitioner lessons in order: SLI specifications, then a target for one of them', () => {
    expect(findUnit(COURSE, 'week-11')?.lessons.map((lesson) => lesson.id)).toEqual([
      'slis-from-user-journeys',
      'sli-to-slo-target',
    ])
    for (const id of ['slis-from-user-journeys', 'sli-to-slo-target']) {
      expect(placementsOf(COURSE, id).map((p) => p.track.id)).toEqual(['practitioner'])
    }
    expect(findUnit(COURSE, 'week-11')?.tiers).toEqual(['browser'])
    expect(specs.do).toMatchObject({
      kind: 'simulation',
      tool: 'journeys',
      scenario: 'publish-sli-specs',
    })
    expect(target.do).toMatchObject({
      kind: 'simulation',
      tool: 'slo',
      scenario: 'publish-pages-target',
    })
  })

  it('is not module 3’s puzzle, and carries one of its own SLIs into the workbench', () => {
    expect(findJourneyScenario('publish-sli-specs')).toBeUndefined()
    const scenario = findSliSpecScenario('publish-sli-specs')!
    const month = findSloScenario('publish-pages-target')!
    expect(month.product).toBe(scenario.product)
    expect(month.goal).toMatchObject({ kind: 'tightestTarget', sli: 'availability' })
    const page = scenario.journeys.find((journey) => journey.id === 'read-a-page')!
    expect(page.answer).toMatchObject({ sliType: 'availability', point: 'load-balancer' })
    expect(month.incidents.map((incident) => incident.id)).toEqual(
      page.failures.map((failure) => failure.id)
    )
  })

  it('carries written briefs with a linked public story, and tool notes in the lesson text', () => {
    for (const lesson of [specs, target]) {
      for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
        expect(lesson.brief, lesson.id).toContain(heading)
      }
      expect(lesson.notes, lesson.id).toBeTruthy()
    }
    expect(specs.brief).toContain('https://engineering.fb.com/2021/10/05/')
    expect(target.brief).toContain('https://about.roblox.com/newsroom/2022/01/')
    expect(specs.notes).toContain('SLI specification:')
  })

  it('links the Workbook chapters and the Art of SLOs as reading, each with a reason', () => {
    const links = [specs, target].flatMap((lesson) => lesson.reading ?? [])
    expect(links.every((item) => item.note)).toBe(true)
    expect(new Set(links.map((item) => item.href))).toEqual(
      new Set([
        'https://sre.google/resources/practices-and-processes/art-of-slos/',
        'https://sre.google/workbook/implementing-slos/',
        'https://sre.google/workbook/slo-engineering-case-studies/',
        'https://docs.cloud.google.com/stackdriver/docs/solutions/slo-monitoring',
      ])
    )
  })

  it('keeps SLI specifications, scored against the rubric’s seven checks', () => {
    expect(specs.keep?.title).toBe('SLI specifications')
    expect(specs.keep?.rubric?.map((item) => item.id)).toEqual([
      'journey-named',
      'good-over-valid',
      'type-fits',
      'threshold-stated',
      'request-or-window',
      'where-measured',
      'what-it-misses',
    ])
    expect(target.keep).toBeUndefined()
  })
})

describe('week 12 (#9)', () => {
  const policy = findLesson(COURSE, 'error-budget-policy')!

  it('lives in week 12 of Practitioner and plays the policy negotiation', () => {
    expect(findUnit(COURSE, 'week-12')?.lessons.map((lesson) => lesson.id)).toEqual([
      'error-budget-policy',
    ])
    expect(placementsOf(COURSE, 'error-budget-policy').map((p) => p.track.id)).toEqual([
      'practitioner',
    ])
    expect(findUnit(COURSE, 'week-12')?.tiers).toEqual(['browser', 'local'])
    expect(policy.do).toMatchObject({
      kind: 'simulation',
      tool: 'decision',
      scenario: 'policy-negotiation',
    })
  })

  it('shares its quarter with Reliability for Everyone module 5, and says how to pair', () => {
    const mine = findScenario('policy-negotiation')!
    const theirs = findScenario('launch-or-fix')!
    expect(findLesson(COURSE, 'launch-or-fix')?.do).toMatchObject({ scenario: theirs.id })
    expect(mine.events).toBe(theirs.events)
    expect(mine.policy).toBe(theirs.policy)
    expect(mine.negotiation).toBeDefined()
    expect(theirs.negotiation).toBeUndefined()
    for (const text of [policy.do.kind === 'simulation' ? policy.do.summary : '', policy.notes]) {
      expect(text).toContain('Reliability for Everyone module 5')
    }
  })

  it('carries a written brief with a linked public story and no tool walkthrough', () => {
    for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
      expect(policy.brief).toContain(heading)
    }
    expect(policy.brief).toContain(
      'https://www.fca.org.uk/news/press-releases/tsb-fined-48m-operational-resilience-failings'
    )
    expect(policy.brief).not.toMatch(/Negotiate again|Sign it and start/)
  })

  it('says plainly that the recording rules come with the local lab', () => {
    expect(policy.summary).toContain('recording rules')
    expect(policy.summary).toContain('local lab')
    expect(policy.notes).toContain('the recording rules come with the local lab')
    expect(policy.keep?.description).toContain('local lab')
  })

  it('links Workbook ch. 2 and 4 and appendices A and B as reading, each with a reason', () => {
    const links = policy.reading ?? []
    expect(links.every((item) => item.note)).toBe(true)
    expect(links.map((item) => item.href)).toEqual([
      'https://sre.google/workbook/implementing-slos/',
      'https://sre.google/workbook/monitoring/',
      'https://sre.google/workbook/slo-document/',
      'https://sre.google/workbook/error-budget-policy/',
    ])
  })

  it('keeps an SLO document and an error budget policy, scored against the rubric’s eight checks', () => {
    expect(policy.keep?.title).toBe('An SLO document and an error budget policy')
    expect(policy.keep?.rubric?.map((item) => item.id)).toEqual([
      'service-and-owners',
      'sli-stated',
      'target-window-budget',
      'why-this-target',
      'consequence-and-exit',
      'override-with-a-price',
      'what-counts',
      'both-sides-sign',
    ])
  })
})

describe('week 13 (#9)', () => {
  const alerting = findLesson(COURSE, 'alerting-on-slos')!

  it('lives in week 13 of Practitioner and plays the Inkwell Publish burn-rate progression', () => {
    expect(findUnit(COURSE, 'week-13')?.lessons.map((lesson) => lesson.id)).toEqual([
      'alerting-on-slos',
    ])
    expect(placementsOf(COURSE, 'alerting-on-slos').map((p) => p.track.id)).toEqual([
      'practitioner',
    ])
    expect(findUnit(COURSE, 'week-13')?.tiers).toEqual(['browser', 'local'])
    expect(alerting.do).toMatchObject({
      kind: 'simulation',
      tool: 'burnrate',
      scenario: 'publish-alert-tuning',
    })
    const set = findBurnRateScenarioSet('publish-alert-tuning')
    expect(set?.product).toBe('Inkwell Publish')
    expect(set?.steps).toHaveLength(3)
  })

  it('carries a written brief with a linked public story, tool notes, and local-lab scope note', () => {
    for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
      expect(alerting.brief).toContain(heading)
    }
    expect(alerting.brief).toContain('https://www.sec.gov/files/litigation/admin/2013/34-70694.pdf')
    expect(alerting.notes).toContain('local-lab half of week 13')
    expect(alerting.notes).toContain('service dashboard')
  })

  it('links Workbook ch. 5, SRE book ch. 6, and Workbook ch. 8 as reading, each with a reason', () => {
    const links = alerting.reading ?? []
    expect(links.every((item) => item.note)).toBe(true)
    expect(new Set(links.map((item) => item.href))).toEqual(
      new Set([
        'https://sre.google/workbook/alerting-on-slos/',
        'https://sre.google/sre-book/monitoring-distributed-systems/',
        'https://sre.google/workbook/on-call/',
      ])
    )
  })

  it('keeps the browser half of the alert rules, scored against the rubric’s seven checks', () => {
    expect(alerting.keep?.title).toBe('Alert rules (browser half)')
    expect(alerting.keep?.description).toContain('local-lab half of week 13')
    expect(alerting.keep?.rubric?.map((item) => item.id)).toEqual([
      'slo-named',
      'burn-rate-and-windows',
      'budget-math',
      'fast-and-slow-covered',
      'severity-split',
      'blip-and-reset-safe',
      'action-and-scope',
    ])
  })
})

describe('week 16 (#10)', () => {
  const command = findLesson(COURSE, 'incident-command-and-comms')!
  const scenario = findWheelScenario('notebooks-export-command')!

  it('lives in week 16 of Practitioner and plays INC-204 as commander, then as comms', () => {
    expect(findUnit(COURSE, 'week-16')?.lessons.map((lesson) => lesson.id)).toEqual([
      'incident-command-and-comms',
    ])
    expect(placementsOf(COURSE, 'incident-command-and-comms').map((p) => p.track.id)).toEqual([
      'practitioner',
    ])
    expect(findUnit(COURSE, 'week-16')?.tiers).toEqual(['browser', 'local'])
    expect(command.do).toMatchObject({
      kind: 'simulation',
      tool: 'wheel',
      scenario: 'notebooks-export-command',
    })
    expect(scenario.roles).toEqual(['commander', 'comms'])
  })

  it('leaves the Phase 4 AI policy reminder where it was', () => {
    const phase = findTrack(COURSE, 'practitioner')!.phases.find((p) => p.id === 'phase-4')!
    expect(phase.notice).toBe('ai-policy-reminder')
    expect(phase.units.filter((unit) => unit.lessons.length > 0).map((unit) => unit.id)).toEqual([
      'week-16',
      'week-17',
    ])
  })

  it('shares its incident with Reliability for Everyone module 6, and says how to pair', () => {
    const theirs = findWheelScenario('notebooks-export-outage')!
    expect(findLesson(COURSE, 'in-the-incident-room')?.do).toMatchObject({ scenario: theirs.id })
    expect(scenario.events).toBe(theirs.events)
    expect(theirs.roles).toEqual(['liaison', 'comms'])
    for (const text of [
      command.do.kind === 'simulation' ? command.do.summary : '',
      command.notes,
    ]) {
      expect(text).toContain('Reliability for Everyone module 6')
    }
  })

  it('carries a written brief with a linked public incident and no tool walkthrough', () => {
    for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
      expect(command.brief).toContain(heading)
    }
    expect(command.brief).toContain(
      'https://www.atlassian.com/engineering/post-incident-review-april-2022-outage'
    )
    expect(command.brief).not.toMatch(/Pause|Take action|hint ladder|scorecard/i)
  })

  it('asks why the commander does not debug, traced to the choice that shows it', () => {
    const why = command.check.find((item) => item.id === 'why-commander-does-not-debug')
    expect(why?.text).toMatch(/\bwhy\b/i)
    expect(why?.from).toBe('notebooks-export-command/commander-debug-alone')
  })

  it('says plainly that the same roles come back on a real drill with the local lab', () => {
    expect(command.notes).toContain('The same roles come back on a real drill with the local lab')
    expect(command.keep?.description).toContain(
      'The same roles come back on a real drill with the local lab'
    )
  })

  it('links the SRE book’s incident chapter and a public incident-command guide, each with a reason', () => {
    const links = command.reading ?? []
    expect(links.every((item) => item.note)).toBe(true)
    expect(links.map((item) => item.href)).toEqual([
      'https://sre.google/sre-book/managing-incidents/',
      'https://sre.google/workbook/incident-response/',
      'https://docs.pagerduty.com/ops-guides/incident-response-guide/incident-commander',
      'https://docs.pagerduty.com/ops-guides/incident-response-guide/scribe',
    ])
  })

  it('keeps three status updates and a handoff note, scored against the rubric’s nine checks', () => {
    expect(command.keep?.title).toBe('Three status updates and a handoff note')
    expect(command.keep?.description).toContain('here you write them')
    expect(command.keep?.rubric?.map((item) => item.id)).toEqual([
      'impact-in-customer-words',
      'safe-and-what-to-do',
      'only-confirmed-facts',
      'next-update-kept',
      'blameless-close',
      'handoff-state-now',
      'handoff-done-with-times',
      'handoff-open-items-owned',
      'handoff-command-named',
    ])
  })
})

describe('week 17 (#10)', () => {
  const lesson = findLesson(COURSE, 'postmortem-contributing-factors')!
  const scenario = findPostmortemReviewScenario('notebooks-export-review')!

  it('lives in week 17 of Practitioner and plays the INC-204 review, not module 7’s scenario', () => {
    expect(findUnit(COURSE, 'week-17')?.lessons.map((item) => item.id)).toEqual([
      'postmortem-contributing-factors',
    ])
    expect(placementsOf(COURSE, 'postmortem-contributing-factors').map((p) => p.track.id)).toEqual([
      'practitioner',
    ])
    expect(findUnit(COURSE, 'week-17')?.tiers).toEqual(['browser'])
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'postmortem',
      scenario: 'notebooks-export-review',
    })
    expect(findLesson(COURSE, 'blameless-postmortems')?.do).toMatchObject({
      scenario: 'notebooks-export-postmortem',
    })
    expect(findPostmortemScenario('notebooks-export-review')).toBeUndefined()
  })

  it('reviews the incident week 16 commanded', () => {
    expect(scenario.metadata.incidentId).toBe('INC-204')
    expect(findWheelScenario('notebooks-export-command')?.title).toContain('May 12')
    expect(scenario.metadata.date).toBe('May 12')
    expect(lesson.notes).toContain('the Inkwell Notebooks outage\nyou commanded in week 16')
  })

  it('carries a written brief whose hook is one of the reading club’s write-ups, and no tool walkthrough', () => {
    for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
      expect(lesson.brief).toContain(heading)
    }
    expect(lesson.brief).toContain('https://aws.amazon.com/message/41926/')
    expect(lesson.brief).not.toMatch(/Check marked|Move up|rank picker|Play the next/i)
  })

  it('runs the reading club in the notes: four public write-ups, each linked, read against three questions', () => {
    const club = [
      'https://aws.amazon.com/message/41926/',
      'https://www.faa.gov/newsroom/faa-notam-statement',
      'https://blog.cloudflare.com/5-december-2025-outage/',
      'https://llis.nasa.gov/llis_lib/pdf/1009464main1_0641-mr.pdf',
    ]
    for (const href of club) expect(lesson.notes).toContain(`](${href})`)
    for (const question of [
      'What were the contributing factors?',
      'Where does the language blame?',
      'Which action items would actually get done?',
    ]) {
      expect(lesson.notes).toContain(question)
    }
    const links = lesson.reading ?? []
    expect(links.every((item) => item.note)).toBe(true)
    expect(links.map((item) => item.href)).toEqual([
      ...club,
      'https://sre.google/sre-book/postmortem-culture/',
      'https://sre.google/workbook/postmortem-culture/',
      'https://docs.pagerduty.com/ops-guides/howie-guide',
      'https://www.kitchensoap.com/2014/11/14/the-infinite-hows-or-the-dangers-of-the-five-whys/',
    ])
    expect(
      links.filter((item) => item.note?.startsWith('reading club')).map((i) => i.href)
    ).toEqual(club)
  })

  it('asks why human error is where an investigation starts, traced to the trap that shows it', () => {
    expect(lesson.check).toHaveLength(6)
    const why = lesson.check.find((item) => item.id === 'why-human-error-starts')
    expect(why?.text).toMatch(/\bwhy\b/i)
    expect(why?.from).toBe('notebooks-export-review/human-error')
    expect(FACTOR_TRAPS).toContain('human-error')
  })

  it('keeps a postmortem for a week 15 drill, and for INC-204 until the local lab ships', () => {
    expect(lesson.keep?.title).toBe('A postmortem')
    expect(findUnit(COURSE, 'week-17')?.artifact).toBe('A postmortem')
    expect(lesson.keep?.description).toContain(
      'Write the postmortem for one of your week 15 drills.'
    )
    expect(lesson.keep?.description).toContain(
      'Until the local lab ships, week 15 has no drills to write about: write it for INC-204, the incident you commanded in week 16'
    )
    expect(lesson.notes).toContain('Those drills need the `sra` lab,\nwhich is not built yet.')
  })

  it('scores it against the rubric’s eight checks', () => {
    expect(lesson.keep?.rubric?.map((item) => item.id)).toEqual([
      'impact-in-customer-terms',
      'timeline-with-times',
      'factors-not-one-cause',
      'no-sentence-blames',
      'what-went-well',
      'action-items-owned',
      'action-items-dated',
      'action-items-checkable',
    ])
  })
})

describe('week 24 (#13)', () => {
  const distributed = findLesson(COURSE, 'distributed-systems-failure-models')!

  it('lives in week 24 of Practitioner and plays the six-scenario on-call failure models set', () => {
    expect(findUnit(COURSE, 'week-24')?.lessons.map((lesson) => lesson.id)).toEqual([
      'distributed-systems-failure-models',
    ])
    expect(
      placementsOf(COURSE, 'distributed-systems-failure-models').map((p) => p.track.id)
    ).toEqual(['practitioner'])
    expect(findUnit(COURSE, 'week-24')?.tiers).toEqual(['browser'])
    expect(distributed.do).toMatchObject({
      kind: 'simulation',
      tool: 'replicas',
      scenario: 'on-call-failure-models',
    })
    const set = findFailureScenarioSet('on-call-failure-models')
    expect(set?.scenarios).toHaveLength(6)
    expect(set?.requiredCorrect).toBe(5)
    expect(distributed.keep).toBeUndefined()
  })

  it('carries a written brief with a linked partition/failover outage, no tool walkthrough, and tool notes', () => {
    for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
      expect(distributed.brief).toContain(heading)
    }
    expect(distributed.brief).toContain(
      'https://github.blog/news-insights/company-news/oct21-post-incident-analysis/'
    )
    expect(distributed.brief).not.toMatch(/Run simulation and compare|New tie-break seed/)
    expect(distributed.notes).toContain('Run simulation and compare')
    expect(distributed.notes).toContain('R + W > N')
  })

  it('links SRE book ch. 23 and 26, the GitHub write-up, and Designing Data-Intensive Applications as reading, each with a reason', () => {
    const links = distributed.reading ?? []
    expect(links.every((item) => item.note)).toBe(true)
    expect(new Set(links.map((item) => item.href))).toEqual(
      new Set([
        'https://sre.google/sre-book/managing-critical-state/',
        'https://sre.google/sre-book/data-integrity/',
        'https://github.blog/news-insights/company-news/oct21-post-incident-analysis/',
        'https://dataintensive.net/',
      ])
    )
  })
})

describe('week 25 (#13)', () => {
  const nalsd = findLesson(COURSE, 'non-abstract-system-design')!

  it('lives in week 25 of Practitioner and plays the 7-step Image Server NALSD workshop', () => {
    expect(findUnit(COURSE, 'week-25')?.lessons.map((lesson) => lesson.id)).toEqual([
      'non-abstract-system-design',
    ])
    expect(placementsOf(COURSE, 'non-abstract-system-design').map((p) => p.track.id)).toEqual([
      'practitioner',
    ])
    expect(findUnit(COURSE, 'week-25')?.tiers).toEqual(['browser'])
    expect(nalsd.do).toMatchObject({
      kind: 'simulation',
      tool: 'capacity',
      scenario: 'inkwell-media-nalsd',
    })
    const workshop = findCapacityWorkshop('inkwell-media-nalsd')
    expect(workshop?.steps.map((step) => step.id)).toEqual([
      'requirements-and-slos',
      'single-machine-design',
      'size-peak-rps',
      'size-annual-storage',
      'size-peak-bandwidth',
      'size-fleet-headroom',
      'bottleneck-and-cost',
    ])
  })

  it('carries a written brief with a linked public scaling story, no tool walkthrough, and credited tool notes', () => {
    for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
      expect(nalsd.brief).toContain(heading)
    }
    expect(nalsd.brief).toContain(
      'https://cloud.google.com/blog/products/containers-kubernetes/bringing-pokemon-go-to-life-on-google-cloud'
    )
    expect(nalsd.brief).not.toMatch(/Check estimate|New numbers|Worked reference calculation/)
    expect(nalsd.notes).toContain('https://sre.google/classroom/imageserver/')
    expect(nalsd.notes).toContain('CC BY 4.0')
    expect(nalsd.notes).toContain('Design document:')
  })

  it('links Workbook ch. 12, SRE Classroom ImageServer, the hook write-up, and Designing Data-Intensive Applications ch. 1 as reading, each with a reason', () => {
    const links = nalsd.reading ?? []
    expect(links.every((item) => item.note)).toBe(true)
    expect(new Set(links.map((item) => item.href))).toEqual(
      new Set([
        'https://sre.google/workbook/non-abstract-design/',
        'https://sre.google/classroom/imageserver/',
        'https://cloud.google.com/blog/products/containers-kubernetes/bringing-pokemon-go-to-life-on-google-cloud',
        'https://dataintensive.net/',
      ])
    )
  })

  it('keeps a design document, scored against the rubric’s seven checks', () => {
    expect(nalsd.keep?.title).toBe('A design document')
    expect(nalsd.keep?.rubric?.map((item) => item.id)).toEqual([
      'requirements-as-numbers',
      'single-machine-baseline',
      'components-sized-with-sums',
      'peak-and-units-right',
      'failure-domains-named',
      'bottleneck-identified',
      'cost-and-tradeoffs-stated',
    ])
  })
})

describe('week 26 (#13)', () => {
  const widerJob = findLesson(COURSE, 'production-readiness-and-engagement')!

  it('lives in week 26 of Practitioner and plays the SRE-lead engagement and PRR scenario', () => {
    expect(findUnit(COURSE, 'week-26')?.lessons.map((lesson) => lesson.id)).toEqual([
      'production-readiness-and-engagement',
    ])
    expect(
      placementsOf(COURSE, 'production-readiness-and-engagement').map((p) => p.track.id)
    ).toEqual(['practitioner'])
    expect(findUnit(COURSE, 'week-26')?.tiers).toEqual(['browser', 'local'])
    expect(widerJob.do).toMatchObject({
      kind: 'simulation',
      tool: 'engagement',
      scenario: 'inkwell-wider-job',
    })
    expect(findEngagementScenario('inkwell-wider-job')).toBeUndefined()
    const scenario = findWiderJobScenario('inkwell-wider-job')!
    expect(scenario.requests).toHaveLength(4)
    expect(scenario.dossier.sections).toHaveLength(9)
    expect(scenario.dossier.items.filter((item) => item.expected === 'blocker')).toHaveLength(5)
  })

  it('carries a written brief with a linked public incident, no tool walkthrough, and notes addressing the week 20 gap', () => {
    for (const heading of ['### The one thing', '### Hook', '### Beats', '### Handoff']) {
      expect(widerJob.brief).toContain(heading)
    }
    expect(widerJob.brief).toContain(
      'https://hacks.mozilla.org/2019/05/technical-details-on-the-recent-firefox-add-on-outage/'
    )
    expect(widerJob.brief).not.toMatch(/Play the launch|Play next two quarters|Start over/)
    expect(widerJob.notes).toContain(
      'When you have released a product in week 20, run this same review on it.'
    )
    expect(widerJob.notes).toContain('Production readiness review:')
  })

  it('asks why an expiring certificate is a reliability finding and traces every check item', () => {
    const whyCert = widerJob.check.find((item) => item.id === 'why-expiring-cert-is-reliability')
    expect(whyCert?.text).toMatch(/\bwhy\b/i)
    expect(whyCert?.from).toBe('inkwell-wider-job/sec-expiring-cert')
    expect(widerJob.check).toHaveLength(5)
  })

  it('links the launch checklist, evolving engagement model, Workbook ch. 18–21, and Building Secure and Reliable Systems as reading', () => {
    const links = widerJob.reading ?? []
    expect(links.every((item) => item.note)).toBe(true)
    expect(new Set(links.map((item) => item.href))).toEqual(
      new Set([
        'https://sre.google/sre-book/reliable-product-launches/',
        'https://sre.google/sre-book/evolving-sre-engagement-model/',
        'https://sre.google/workbook/engagement-model/',
        'https://sre.google/workbook/reaching-beyond/',
        'https://sre.google/workbook/team-lifecycles/',
        'https://sre.google/workbook/organizational-change/',
        'https://sre.google/books/building-secure-reliable-systems/',
        'https://hacks.mozilla.org/2019/05/technical-details-on-the-recent-firefox-add-on-outage/',
      ])
    )
  })

  it('keeps a readiness review, scored against the rubric’s seven checks, and mentions week 20', () => {
    expect(widerJob.keep?.title).toBe('A readiness review')
    expect(widerJob.keep?.description).toContain(
      'When you have released a product in week 20, run this same review on it.'
    )
    expect(widerJob.keep?.rubric?.map((item) => item.id)).toEqual([
      'service-and-scope',
      'nine-areas-checked',
      'security-as-reliability',
      'blockers-separated',
      'clear-verdict',
      'exit-criteria-owned',
      'engagement-and-pager',
    ])
  })
})

describe('Reliability for Everyone module 2 (#6)', () => {
  const lesson = findLesson(COURSE, 'how-reliable-is-enough')!

  it('lives in module 2 of Reliability for Everyone and plays the year-long nines scenario', () => {
    expect(placementFor(COURSE, 'how-reliable-is-enough')?.unit.id).toBe('module-02')
    expect(placementsOf(COURSE, 'how-reliable-is-enough').map((p) => p.track.id)).toEqual([
      'everyone',
    ])
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'decision',
      scenario: 'nines-year',
    })
    expect(findScenario('nines-year')?.turnUnit).toBe('quarter')
  })

  it('carries a written video brief and checks why 100% is the wrong target', () => {
    expect(lesson.brief).toContain('### The one thing')
    expect(lesson.brief).toContain('### Hook')
    expect(lesson.brief).toContain('### Beats')
    expect(lesson.brief).toContain('### Handoff')
    expect(
      lesson.check.some((item) => /\bwhy\b/i.test(item.text) && item.text.includes('100%'))
    ).toBe(true)
  })
})

describe('Reliability for Everyone module 3 (#6)', () => {
  const lesson = findLesson(COURSE, 'customer-journeys-to-slis')!

  it('lives in module 3 of Reliability for Everyone and plays the journeys scenario', () => {
    expect(placementFor(COURSE, 'customer-journeys-to-slis')?.unit.id).toBe('module-03')
    expect(placementsOf(COURSE, 'customer-journeys-to-slis').map((p) => p.track.id)).toEqual([
      'everyone',
    ])
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'journeys',
      scenario: 'notebooks-journeys',
    })
    const scenario = findJourneyScenario('notebooks-journeys')
    expect(scenario?.journeys).toHaveLength(4)
  })

  it('carries a written video brief and checks why bad measurements hide customer pain', () => {
    expect(lesson.brief).toContain('### The one thing')
    expect(lesson.brief).toContain('### Hook')
    expect(lesson.brief).toContain('### Beats')
    expect(lesson.brief).toContain('### Handoff')
    expect(lesson.check.some((item) => /\bwhy\b/i.test(item.text))).toBe(true)
  })
})

describe('Reliability for Everyone module 4 (#6)', () => {
  const lesson = findLesson(COURSE, 'spending-the-error-budget')!

  it('lives in module 4 of Reliability for Everyone and plays the quarter SLO workbench scenario', () => {
    expect(placementFor(COURSE, 'spending-the-error-budget')?.unit.id).toBe('module-04')
    expect(placementsOf(COURSE, 'spending-the-error-budget').map((p) => p.track.id)).toEqual([
      'everyone',
    ])
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'slo',
      scenario: 'notebooks-quarter-budget',
    })
    const scenario = findSloScenario('notebooks-quarter-budget')
    expect(scenario?.windowDays).toBe(90)
    expect(scenario?.periodLabel).toBe('quarter')
    expect(scenario?.showBudgetPosture).toBe(true)
  })

  it('carries a written video brief and checks error budgets as a spending decision', () => {
    expect(lesson.brief).toContain('### The one thing')
    expect(lesson.brief).toContain('### Hook')
    expect(lesson.brief).toContain('### Beats')
    expect(lesson.brief).toContain('### Handoff')
    expect(lesson.check.some((item) => /\bwhy\b/i.test(item.text))).toBe(true)
  })
})

describe('Reliability for Everyone module 5 (#6)', () => {
  const lesson = findLesson(COURSE, 'launch-or-fix')!

  it('lives in module 5 of Reliability for Everyone and plays the launch-or-fix decision scenario', () => {
    expect(placementFor(COURSE, 'launch-or-fix')?.unit.id).toBe('module-05')
    expect(placementsOf(COURSE, 'launch-or-fix').map((p) => p.track.id)).toEqual(['everyone'])
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'decision',
      scenario: 'launch-or-fix',
    })
    const scenario = findScenario('launch-or-fix')
    expect(scenario?.turnUnit).toBe('sprint')
    expect(scenario?.policy).toBeDefined()
    expect(scenario?.keep).toBeUndefined()
  })

  it('carries a written video brief and checks why the error budget policy removes the argument', () => {
    expect(lesson.brief).toContain('### The one thing')
    expect(lesson.brief).toContain('### Hook')
    expect(lesson.brief).toContain('### Beats')
    expect(lesson.brief).toContain('### Handoff')
    expect(lesson.check.some((item) => /\bwhy\b/i.test(item.text))).toBe(true)
  })
})

describe('Reliability for Everyone module 6 (#6)', () => {
  const lesson = findLesson(COURSE, 'in-the-incident-room')!

  it('lives in module 6 of Reliability for Everyone and plays the shared INC-204 wheel scenario', () => {
    expect(placementFor(COURSE, 'in-the-incident-room')?.unit.id).toBe('module-06')
    expect(placementsOf(COURSE, 'in-the-incident-room').map((p) => p.track.id)).toEqual([
      'everyone',
    ])
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'wheel',
      scenario: 'notebooks-export-outage',
    })
    const scenario = findWheelScenario('notebooks-export-outage')
    expect(scenario?.roles).toEqual(['liaison', 'comms'])
    expect(scenario?.events?.length).toBeGreaterThanOrEqual(4)
    expect(lesson.keep).toBeUndefined()

    const everyone = findTrack(COURSE, 'everyone')!
    const numberedModules = everyone.phases
      .flatMap((phase) => phase.units)
      .filter((unit) => unit.kind === 'module')
    expect(numberedModules).toHaveLength(9)
    expect(numberedModules.every((unit) => unit.lessons.length > 0)).toBe(true)
  })

  it('carries a written video brief and checks severity, incident roles, and helpful status updates', () => {
    expect(lesson.brief).toContain('### The one thing')
    expect(lesson.brief).toContain('### Hook')
    expect(lesson.brief).toContain('### Beats')
    expect(lesson.brief).toContain('### Handoff')
    expect(lesson.check.some((item) => /\bwhy\b/i.test(item.text))).toBe(true)
    expect(lesson.reading?.length).toBeGreaterThanOrEqual(3)
  })
})

describe('Reliability for Everyone module 7 (#6)', () => {
  const lesson = findLesson(COURSE, 'blameless-postmortems')!

  it('lives in module 7 of Reliability for Everyone and plays the postmortem scenario', () => {
    expect(placementFor(COURSE, 'blameless-postmortems')?.unit.id).toBe('module-07')
    expect(placementsOf(COURSE, 'blameless-postmortems').map((p) => p.track.id)).toEqual([
      'everyone',
    ])
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'postmortem',
      scenario: 'notebooks-export-postmortem',
    })
    const scenario = findPostmortemScenario('notebooks-export-postmortem')
    expect(scenario?.sentences.filter((s) => s.kind === 'blaming')).toHaveLength(5)
    expect(scenario?.backlog).toHaveLength(8)
    expect(lesson.keep).toBeUndefined()
  })

  it('carries a written video brief and checks blamelessness and roadmap follow-through', () => {
    expect(lesson.brief).toContain('### The one thing')
    expect(lesson.brief).toContain('### Hook')
    expect(lesson.brief).toContain('### Beats')
    expect(lesson.brief).toContain('### Handoff')
    expect(lesson.check.some((item) => /\bwhy\b/i.test(item.text))).toBe(true)
    expect(lesson.reading?.length).toBeGreaterThanOrEqual(3)
  })
})

describe('Reliability for Everyone module 8 (#6)', () => {
  const lesson = findLesson(COURSE, 'working-with-sre')!

  it('lives in module 8 of Reliability for Everyone and plays the engagement scenario', () => {
    expect(placementFor(COURSE, 'working-with-sre')?.unit.id).toBe('module-08')
    expect(placementsOf(COURSE, 'working-with-sre').map((p) => p.track.id)).toEqual(['everyone'])
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'engagement',
      scenario: 'inkwell-sre-engagement',
    })
    const scenario = findEngagementScenario('inkwell-sre-engagement')
    expect(scenario?.teams).toHaveLength(3)
    expect(scenario?.sreCapacityUnits).toBe(4)
    expect(lesson.keep).toBeUndefined()
  })

  it('carries a written video brief and checks engagement models, toil as cost, and harmful asks', () => {
    expect(lesson.brief).toContain('### The one thing')
    expect(lesson.brief).toContain('### Hook')
    expect(lesson.brief).toContain('### Beats')
    expect(lesson.brief).toContain('### Handoff')
    expect(lesson.check.some((item) => /\bwhy\b/i.test(item.text))).toBe(true)
    expect(lesson.reading?.length).toBeGreaterThanOrEqual(4)
  })
})

describe('Reliability for Everyone module 9 (#6)', () => {
  const lesson = findLesson(COURSE, 'ai-in-the-incident-room')!

  it('lives in module 9 of Reliability for Everyone and plays the aisummary scenario', () => {
    expect(placementFor(COURSE, 'ai-in-the-incident-room')?.unit.id).toBe('module-09')
    expect(placementsOf(COURSE, 'ai-in-the-incident-room').map((p) => p.track.id)).toEqual([
      'everyone',
    ])
    expect(lesson.do).toMatchObject({
      kind: 'simulation',
      tool: 'aisummary',
      scenario: 'inkwell-ai-incident-room',
    })
    const scenario = findAiSummaryScenario('inkwell-ai-incident-room')
    expect(scenario?.incidents).toHaveLength(3)
    expect(scenario?.actions).toHaveLength(8)
    expect(scenario?.replays).toHaveLength(2)
    expect(lesson.keep).toBeUndefined()
  })

  it('carries a written video brief and checks verifying summaries and agent boundaries', () => {
    expect(lesson.brief).toContain('### The one thing')
    expect(lesson.brief).toContain('### Hook')
    expect(lesson.brief).toContain('### Beats')
    expect(lesson.brief).toContain('### Handoff')
    expect(lesson.check.some((item) => /\bwhy\b/i.test(item.text))).toBe(true)
    expect(lesson.reading?.length).toBeGreaterThanOrEqual(4)
  })
})

describe('validateVideos', () => {
  const lessonId = lessonsOf(findTrack(COURSE, 'practitioner')!)[0].id
  const video: LessonVideo = {
    src: 'https://videos.example/boxes.mp4',
    captions: 'https://videos.example/boxes.vtt',
    transcript: 'A copy that dies comes back.',
    duration: 600,
    chapters: [
      { title: 'The hook', start: 0 },
      { title: 'Desired and actual', start: 120 },
      { title: 'Over to you', start: 540 },
    ],
  }
  const problemsFor = (change: Partial<LessonVideo>, id = lessonId) =>
    validateVideos(COURSE, { [id]: { ...video, ...change } })

  it('accepts the shipped manifest', () => {
    expect(validateVideos(COURSE, VIDEOS)).toEqual([])
  })

  it('accepts an entry with captions, a transcript and chapters in order', () => {
    expect(problemsFor({})).toEqual([])
    expect(problemsFor({ chapters: [] })).toEqual([])
  })

  it('rejects a key that is not a lesson id', () => {
    expect(problemsFor({}, 'no-such-lesson')).toEqual([
      'video for "no-such-lesson" does not match any lesson id',
    ])
    expect(problemsFor({}, 'toString')).toHaveLength(1)
  })

  it('rejects an entry with no source, captions, transcript or duration', () => {
    expect(problemsFor({ src: '' })).toEqual([`video for "${lessonId}" has no source`])
    expect(problemsFor({ captions: ' ' })).toEqual([`video for "${lessonId}" has no captions`])
    expect(problemsFor({ transcript: '' })).toEqual([`video for "${lessonId}" has no transcript`])
    expect(problemsFor({ duration: 0, chapters: [] })).toEqual([
      `video for "${lessonId}" has no duration`,
    ])
    expect(problemsFor({ duration: Number.NaN, chapters: [] })).toHaveLength(1)
  })

  it('rejects chapters that are out of order or repeat a start', () => {
    const chapters = [
      { title: 'The hook', start: 0 },
      { title: 'Over to you', start: 540 },
      { title: 'Desired and actual', start: 120 },
      { title: 'Again', start: 120 },
    ]
    expect(problemsFor({ chapters })).toEqual([
      `chapter "Desired and actual" in the video for "${lessonId}" is out of order`,
      `chapter "Again" in the video for "${lessonId}" is out of order`,
    ])
  })

  it('rejects a chapter outside the video or without a title', () => {
    expect(problemsFor({ chapters: [{ title: 'Late', start: 600 }] })).toEqual([
      `chapter "Late" in the video for "${lessonId}" starts past the end of the video`,
    ])
    expect(problemsFor({ chapters: [{ title: 'Early', start: -1 }] })).toEqual([
      `chapter "Early" in the video for "${lessonId}" starts before the video does`,
    ])
    expect(problemsFor({ chapters: [{ title: '', start: 0 }] })).toEqual([
      `chapter 1 in the video for "${lessonId}" has no title`,
    ])
  })
})

describe('placement checks (#33)', () => {
  const problemsWith = (unitId: string, placement: PlacementCheck) => {
    const course: Course = structuredClone(COURSE)
    const unit = course.tracks[0].phases
      .flatMap((phase) => phase.units)
      .find((u) => u.id === unitId)!
    unit.placement = placement
    return validateCourse(course, CHAPTER_IDS, SCENARIO_IDS, MISSION_IDS, PATH_SCENARIO_IDS)
  }
  const DRAWS = [0, 0.25, 0.5, 0.999999]

  it('are declared for weeks 5 and 6, from what each week’s lesson plays', () => {
    expect(findUnit(COURSE, 'week-05')?.placement).toEqual({
      tool: 'terminal',
      missions: ['config-hunt', 'log-one-request'],
      pass: 2,
    })
    const week6 = findUnit(COURSE, 'week-06')?.placement
    expect(week6?.tool).toBe('path')
    expect(week6 && placementItems(week6)).toHaveLength(3)
    expect(findUnit(COURSE, 'week-07')?.placement).toBeUndefined()
    expect(findUnit(COURSE, 'week-08')?.placement).toBeUndefined()
  })

  it('rejects a check that names a mission that does not exist, or one the week does not play', () => {
    expect(problemsWith('week-05', { tool: 'terminal', missions: ['nope'], pass: 1 })).toEqual([
      'placement check for "week-05" refers to unknown mission "nope"',
    ])
    expect(problemsWith('week-05', { tool: 'terminal', missions: ['disk-full'], pass: 1 })).toEqual(
      ['placement check for "week-05" uses mission "disk-full", which no lesson in the unit plays']
    )
  })

  it('rejects a check that names a scenario or a set that does not exist, or a set the week does not play', () => {
    expect(
      problemsWith('week-06', {
        tool: 'path',
        set: 'follow-the-packet',
        scenarios: ['old-price', 'nope'],
        pass: 2,
      })
    ).toEqual([
      'placement check for "week-06" refers to unknown path scenario "follow-the-packet/nope"',
    ])
    expect(
      problemsWith('week-06', { tool: 'path', set: 'nope', scenarios: ['old-price'], pass: 1 })
    ).toEqual(['placement check for "week-06" refers to unknown path scenario set "nope"'])
    expect(
      problemsWith('week-05', {
        tool: 'path',
        set: 'follow-the-packet',
        scenarios: ['old-price'],
        pass: 1,
      })
    ).toEqual([
      'placement check for "week-05" uses scenario set "follow-the-packet", which no lesson in the unit plays',
    ])
  })

  it('rejects an empty check, a repeat, a pass mark it cannot reach, and a week with no lesson', () => {
    expect(problemsWith('week-05', { tool: 'terminal', missions: [], pass: 1 })).toEqual([
      'placement check for "week-05" lists nothing to play',
      'placement check for "week-05" asks for 1 passes out of 0',
    ])
    expect(
      problemsWith('week-05', {
        tool: 'terminal',
        missions: ['config-hunt', 'config-hunt'],
        pass: 3,
      })
    ).toEqual([
      'placement check for "week-05" lists "config-hunt" twice',
      'placement check for "week-05" asks for 3 passes out of 2',
    ])
    expect(
      problemsWith('week-05', { tool: 'terminal', missions: ['config-hunt'], pass: 0 })
    ).toEqual(['placement check for "week-05" asks for 0 passes out of 1'])
    expect(
      problemsWith('week-08', { tool: 'terminal', missions: ['config-hunt'], pass: 1 })
    ).toEqual([
      'placement check for "week-08" has no lesson to place out of',
      'placement check for "week-08" uses mission "config-hunt", which no lesson in the unit plays',
    ])
  })

  it('draws seeds no lesson draws, and no path scenario starts on', () => {
    for (const draw of DRAWS) {
      expect(lessonSeed(draw)).toBeLessThan(LESSON_SEEDS)
      expect(placementSeed(draw)).toBeGreaterThanOrEqual(LESSON_SEEDS)
      expect(Number.isSafeInteger(placementSeed(draw))).toBe(true)
    }
    for (const set of PATH_SETS) {
      for (const scenario of set.scenarios) expect(scenario.seed).toBeLessThan(LESSON_SEEDS)
    }
  })

  it('seeds a different box for each of week 5’s missions than the lesson’s draw does', () => {
    const week5 = findUnit(COURSE, 'week-05')!.placement!
    for (const id of placementItems(week5)) {
      const mission = findMission(id)!
      expect(mission.runtime).toBe('shell')
      for (const draw of DRAWS) {
        expect(mission.seed(placementSeed(draw)).facts, id).not.toEqual(
          mission.seed(lessonSeed(draw)).facts
        )
      }
    }
  })
})
