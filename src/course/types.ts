/**
 * The course as plain data (#39): tracks → phases → units → lessons. Framework-free, like
 * `src/content`, so it can be validated and tested without a browser and read by both the academy
 * shell and the game page.
 *
 * **Lesson IDs are permanent.** Course progress is keyed by them (`src/progress`), so renaming one
 * silently loses every learner's progress on that lesson. Reorder, retitle or move lessons freely;
 * never change an `id`.
 */

import type { PolicyNotice } from './policy'

/** Where a lesson runs: the three tiers in docs/curriculum.md section 3. */
export type Tier = 'browser' | 'local' | 'cloud'

export type TrackId = 'practitioner' | 'everyone'

/** One "know before moving on" item. Its `id` is permanent within its lesson. */
export interface CheckItem {
  id: string
  text: string
  /**
   * Where the lesson teaches this, so every item traces to something the learner actually did:
   * `<chapter id>/<step id>` for a game lesson, `<scenario id>/<decision type, negotiation clause id, "quarter"
   * or "keep">` for a decision simulation, `<set id>/<scenario id or "keep">` for a path simulation,
   * `<scenario id>/<event id, SLI id, "target", or "goal">` for an SLO workbench simulation,
   * `<scenario id>/<journey id, flaw id, "ranking", or "goal">` for a journeys simulation that
   * ranks and picks, `<scenario id>/<journey id, failure id, SLI type, basis, measuring point, or
   * "goal">` for one that writes SLI specifications,
   * `<scenario id>/<sentence id, rewrite flaw id, backlog item id, "marks", "rewrites", "roadmap", or "goal">`
   * for a postmortem simulation that ranks against a roadmap, `<scenario id>/<sentence id, rewrite
   * flaw id, factor candidate id, factor trap id, action item id, action flaw id, proposal id,
   * exposure id, "marks", "rewrites", "factors", "action-items", "plan", or "goal">` for a
   * postmortem review, `<scenario id>/<team id, model id, trap id, response id, "capacity", "toil", "health-report", or "goal">`
   * for an engagement simulation (or `<scenario id>/<request id, SRE model id, dossier section id, dossier item id, launch decision, "team-health", "readiness-review", "goal", or "keep">` for a wider-job simulation), `<scenario id>/<incident id, mistake kind, "all-correct", action id, replay id, "summaries", "policy", or "goal">`
   * for an aisummary simulation, `<scenario id>/<role, node id, choice id, event id, or "goal">`
   * for a wheel simulation, `<scenario or set id>/<step id, incident id, noise reason, "goal", or "keep">`
   * for a burn-rate simulation, `<set id>/<scenario id, outcome class, or "goal">` for a replicas
   * simulation, `<workshop or exercise id>/<step id, quantity id, mistake kind, "goal", or "keep">`
   * for a capacity simulation, `<mission id>/goal` for terminal missions. Tests check that it
   * exists.
   */
  from?: string
}

export type SimulationTool =
  | 'decision'
  | 'path'
  | 'slo'
  | 'journeys'
  | 'postmortem'
  | 'engagement'
  | 'aisummary'
  | 'wheel'
  | 'burnrate'
  | 'replicas'
  | 'capacity'

/** One yes-or-no check a learner scores their own Keep against. Its `id` is permanent. */
export interface RubricItem {
  readonly id: string
  readonly check: string
  readonly yesWhen: string
}

/**
 * The interactive part of a lesson. New kinds (a local lab) are added here as their epics land.
 */
export type LessonDo =
  /** Feauxbernetes chapters, played on the game page, in order. IDs from `src/content/chapters`. */
  | { kind: 'game'; chapters: string[]; summary: string }
  /**
   * A simulation, played on the lesson page itself. `tool` says which toolkit player runs it, and
   * `scenario` is looked up in that tool's registry: a decision scenario from
   * `@sra/engine/decision/scenarios` (docs/design/nines-game.md), a path scenario set from
   * `@sra/engine/netpath/scenarios` (docs/design/week-6-follow-the-packet.md), an SLO scenario
   * from `@sra/engine/slo/scenarios` (docs/design/slo-workbench.md), a journeys scenario from
   * `@sra/engine/journeys/scenarios` (docs/design/everyone-module-3.md, or an SLI specification
   * scenario from the same registry file, docs/design/week-11-slis.md), a postmortem scenario
   * from `@sra/engine/postmortem/scenarios` (docs/design/everyone-module-7.md, or a postmortem
   * review from the same registry file, docs/design/week-17-postmortems.md), an engagement
   * scenario from `@sra/engine/engagement/scenarios` (docs/design/everyone-module-8.md, or a
   * wider-job SRE engagement and production readiness review scenario from the same registry file,
   * docs/design/week-26-wider-job.md), an
   * AI-summary scenario from `@sra/engine/aisummary/scenarios` (docs/design/everyone-module-9.md),
   * a Paper Wheel of Misfortune incident from `@sra/engine/wheel/scenarios`
   * (docs/design/wheel-of-misfortune.md, docs/design/everyone-module-6.md,
   * docs/design/week-16-incident-management.md), a burn-rate alert
   * scenario or progression set from `@sra/engine/burnrate/scenarios`
   * (docs/design/burn-rate-simulator.md, docs/design/week-13-alerting.md), a failure-models
   * scenario set from `@sra/engine/replicas/scenarios`
   * (docs/design/failure-models.md, docs/design/week-24-distributed-systems.md), or a capacity
   * calculator exercise or NALSD workshop from `@sra/engine/capacity/scenarios`
   * (docs/design/capacity-calculators.md, docs/design/week-25-system-design.md).
   */
  | { kind: 'simulation'; tool: SimulationTool; scenario: string; summary: string }
  | { kind: 'terminal'; missions: string[]; summary: string }
  /** Anything without a dedicated player yet: described in text. */
  | { kind: 'text'; summary: string }

/** One further-reading link. Linked only, never reproduced (see docs/authoring.md on licensing). */
export interface ReadingItem {
  readonly title: string
  readonly href: string
  /** One line on why to read it now. */
  readonly note?: string
}

export interface Lesson {
  /** Permanent, kebab-case, unique across the whole course. See the note at the top of this file. */
  id: string
  title: string
  /** One or two sentences: what the learner does and leaves with. */
  summary: string
  /** Watch: the written video brief, shown until `videos.ts` has an entry for this lesson. Markdown. */
  brief?: string
  /** The lesson's own text, shown above the Do step: tool walkthroughs and the like. Markdown. */
  notes?: string
  do: LessonDo
  /** Check: the "know before moving on" list. May be empty while content is being written. */
  check: CheckItem[]
  /** Keep: the artifact the lesson produces, if it has one. */
  keep?: {
    title: string
    description: string
    /** When present, the learner scores their own work against these on the lesson page. */
    rubric?: readonly RubricItem[]
  }
  /** Further reading, linked, never reproduced (see docs/authoring.md on licensing). */
  reading?: ReadingItem[]
}

/** A lesson whose Do step is game chapters. */
export type GameLesson = Lesson & { do: Extract<LessonDo, { kind: 'game' }> }

/** A lesson whose Do step is a decision simulation. */
export type SimulationLesson = Lesson & { do: Extract<LessonDo, { kind: 'simulation' }> }

export type TerminalLesson = Lesson & { do: Extract<LessonDo, { kind: 'terminal' }> }

export type PlacementCheck =
  | { readonly tool: 'terminal'; readonly missions: readonly string[]; readonly pass: number }
  | {
      readonly tool: 'path'
      readonly set: string
      readonly scenarios: readonly string[]
      readonly pass: number
    }

/** A Practitioner week or a Reliability for Everyone module. */
export interface Unit {
  /** Permanent, like lesson IDs. */
  id: string
  kind: 'week' | 'module' | 'capstone'
  /** Week or module number as the spec gives it. Capstones have none. */
  number?: number
  title: string
  /** The activity, from the spec's tables. */
  activity: string
  /** The artifact the unit produces, from the spec's tables. */
  artifact?: string
  tiers: Tier[]
  /** Further reading for the unit, linked, never reproduced (see docs/authoring.md on licensing). */
  reading?: ReadingItem[]
  /** Empty until the unit's content is written: shown as "coming soon". */
  lessons: Lesson[]
  placement?: PlacementCheck
}

export interface Phase {
  id: string
  title: string
  /** e.g. "Weeks 1–4". */
  span: string
  tiers: Tier[]
  summary: string
  /** The phase's culture thread (spec section 6). */
  culture?: string
  /** Shown at the start of the phase, e.g. the AI policy reminder at Phase 4. */
  notice?: PolicyNotice
  units: Unit[]
}

export interface Track {
  id: TrackId
  title: string
  audience: string
  length: string
  runsIn: string
  /** What a graduate can do, from spec section 1. */
  outcomes: string[]
  /** Shown at the top of the track: the AI policy. */
  notice?: PolicyNotice
  phases: Phase[]
}

export interface Course {
  tracks: Track[]
}
