import { lazy, Suspense, useEffect, useId } from 'react'
import { useLocation, useParams, useSearchParams } from 'react-router'

import { findAiSummaryScenario } from '@sra/engine/aisummary/scenarios'
import { findBurnRateScenario, findBurnRateScenarioSet } from '@sra/engine/burnrate/scenarios'
import { findCapacityExercise, findCapacityWorkshop } from '@sra/engine/capacity/scenarios'
import { findScenario } from '@sra/engine/decision/scenarios'
import { findEngagementScenario, findWiderJobScenario } from '@sra/engine/engagement/scenarios'
import { findJourneyScenario, findSliSpecScenario } from '@sra/engine/journeys/scenarios'
import { INKWELL_PATH } from '@sra/engine/netpath'
import { findPathSet } from '@sra/engine/netpath/scenarios'
import {
  findPostmortemReviewScenario,
  findPostmortemScenario,
} from '@sra/engine/postmortem/scenarios'
import { findFailureScenarioSet } from '@sra/engine/replicas/scenarios'
import { findSloScenario } from '@sra/engine/slo/scenarios'
import { findMission } from '@sra/engine/terminal/missions'
import { findWheelScenario } from '@sra/engine/wheel/scenarios'
import {
  COURSE,
  findLesson,
  findVideo,
  lessonSeed,
  neighbors,
  placementFor,
  VIDEOS,
  type Lesson,
  type TrackId,
  type Unit,
} from '../course'
import { AiSummaryPlayer } from '../features/aisummary'
import { BurnRateProgression, BurnRateSimulator } from '../features/burnrate'
import { CapacityCalculator, CapacityWorkshopPlayer } from '../features/capacity'
import { EngagementPlayer, WiderJobPlayer } from '../features/engagement'
import { JourneysPlayer, SliSpecPlayer } from '../features/journeys'
import { PathExplorer } from '../features/netpath'
import { NinesGame, PolicyNegotiation } from '../features/nines'
import { target } from '../features/nines/format'
import { PostmortemPlayer, PostmortemReviewPlayer } from '../features/postmortem'
import { FailureModelPlayer } from '../features/replicas'
import { SloWorkbench } from '../features/slo'
import { WheelPlayer } from '../features/wheel'
import { Markdown } from '../features/shared/Markdown'
import {
  lessonStatus,
  setChecked,
  setComplete,
  setKeep,
  visitLesson,
  type LessonKeep,
  type LessonStatus,
} from '../progress/progress'
import { browserStorage } from '../progress/store'
import { useProgress, useProgressStore } from '../progress/react'
import { Button, Heading, Link } from '../ui'
import styles from './LessonPage.module.css'
import { lessonHref, PLACEMENT_TERMS, placementHref, playHref, unitLabel } from './links'
import { NotFound } from './NotFound'
import { ReadingList, TierBadges } from './parts'
import { RouteLink } from './RouteLink'
import { RubricKeep } from './RubricKeep'
import { Watch } from './Watch'

const TerminalMissions = lazy(() =>
  import('../features/terminal').then((module) => ({ default: module.TerminalMissions }))
)

const randomSeed = () => lessonSeed(Math.random())

function cameFromFailedPlacement(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    'placement' in state &&
    state.placement === 'failed'
  )
}

/** `#/lesson/:lessonId`: Watch, Do, Check, Keep (#41). */
export function LessonPage() {
  const { lessonId = '' } = useParams()
  const [search] = useSearchParams()
  const store = useProgressStore()
  const progress = useProgress()
  const location = useLocation()

  const lesson = findLesson(COURSE, lessonId)
  const requestedTrack = search.get('track') as TrackId | null
  const placement = placementFor(COURSE, lessonId, requestedTrack ?? progress.lastTrack)
  const trackId = placement?.track.id

  useEffect(() => {
    if (lesson) store.update((current) => visitLesson(current, lesson.id, trackId, new Date()))
  }, [lesson, trackId, store])

  if (!lesson || !placement) return <NotFound />

  const { track, phase, unit } = placement
  const { previous, next } = neighbors(track, lesson.id)
  const reading = [...(lesson.reading ?? []), ...(unit.reading ?? [])]
  const record = progress.lessons[lesson.id]
  const checked = new Set(record?.checked ?? [])
  const complete = Boolean(record?.completedAt)
  const unitName = unitLabel(unit)

  return (
    <article className={styles.page}>
      <header className={styles.header}>
        <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
          <ol>
            <li>
              <RouteLink to={`/course/${track.id}`}>{track.title}</RouteLink>
            </li>
            {track.phases.length > 1 && <li>{phase.title}</li>}
            <li aria-current="page">{unitName}</li>
          </ol>
        </nav>

        <Heading level={1}>{lesson.title}</Heading>
        <p className={styles.summary}>{lesson.summary}</p>
        {cameFromFailedPlacement(location.state) && (
          <p className={styles.notice} role="status">
            The placement check didn't pass this time, and that costs nothing. This is the lesson it
            would have skipped.
          </p>
        )}
        {unit.placement && (
          <PlacementNote
            unit={unit}
            trackId={track.id}
            status={lessonStatus(progress, lesson.id)}
          />
        )}
      </header>

      <section className={styles.section} aria-labelledby="watch">
        <Heading level={2} id="watch">
          Watch
        </Heading>
        <Watch lesson={lesson} video={findVideo(VIDEOS, lesson.id)} storage={browserStorage()} />
      </section>

      <section className={styles.section} aria-labelledby="do">
        <Heading level={2} id="do">
          Do
        </Heading>
        <p className={styles.paragraph}>
          <TierBadges tiers={unit.tiers} />
        </p>
        {lesson.notes && <Markdown source={lesson.notes} className={styles.brief} />}
        <DoPart lesson={lesson} trackId={track.id} />
      </section>

      <section className={styles.section} aria-labelledby="check">
        <Heading level={2} id="check">
          Check
        </Heading>
        <p className={styles.paragraph}>Before moving on, make sure you can do each of these.</p>
        {lesson.check.length === 0 ? (
          <p className={styles.placeholder}>
            The checklist for this lesson is still being written.
          </p>
        ) : (
          <ul className={styles.checklist}>
            {lesson.check.map((item) => (
              <CheckRow
                key={item.id}
                text={item.text}
                checked={checked.has(item.id)}
                onChange={(value) =>
                  store.update((current) =>
                    setChecked(current, lesson.id, item.id, value, new Date())
                  )
                }
              />
            ))}
          </ul>
        )}
        <div className={styles.actions}>
          <Button
            variant={complete ? 'secondary' : 'primary'}
            aria-pressed={complete}
            onClick={() =>
              store.update((current) => setComplete(current, lesson.id, !complete, new Date()))
            }
          >
            {complete ? 'Completed. Mark as not done' : 'Mark lesson complete'}
          </Button>
        </div>
      </section>

      {lesson.keep && (
        <section className={styles.section} aria-labelledby="keep">
          <Heading level={2} id="keep">
            Keep
          </Heading>
          <Heading level={3} size="md">
            {lesson.keep.title}
          </Heading>
          {record?.keep ? (
            <Kept keep={record.keep} />
          ) : lesson.keep.rubric ? (
            <RubricKeep description={lesson.keep.description} rubric={lesson.keep.rubric} />
          ) : (
            <p className={styles.paragraph}>{lesson.keep.description}</p>
          )}
        </section>
      )}

      {reading.length > 0 && (
        <section className={styles.section} aria-labelledby="reading">
          <Heading level={2} id="reading">
            Reading
          </Heading>
          <ReadingList items={reading} />
        </section>
      )}

      <nav aria-label="Lessons" className={styles.pager}>
        {previous ? (
          <RouteLink to={lessonHref(previous.id, track.id)} rel="prev">
            ← {previous.title}
          </RouteLink>
        ) : (
          <span />
        )}
        {next ? (
          <RouteLink to={lessonHref(next.id, track.id)} rel="next">
            {next.title} →
          </RouteLink>
        ) : (
          <RouteLink to={`/course/${track.id}`}>Back to the course map</RouteLink>
        )}
      </nav>
    </article>
  )
}

function PlacementNote({
  unit,
  trackId,
  status,
}: {
  unit: Unit
  trackId: TrackId
  status: LessonStatus
}) {
  switch (status) {
    case 'complete':
      return null
    case 'placed-out':
      return (
        <p className={styles.notice}>
          <strong>Placed out.</strong> You passed this week's placement check, so it counts as done,
          and your portfolio entry for it stays empty. You can still play it: mark the lesson
          complete below, and complete replaces placed out.
        </p>
      )
    case 'not-started':
    case 'in-progress':
      return (
        <p className={styles.notice}>
          Already know this?{' '}
          <RouteLink to={placementHref(unit.id, trackId)}>
            Take the {unitLabel(unit).toLowerCase()} placement check
          </RouteLink>
          . {PLACEMENT_TERMS}
        </p>
      )
    default:
      return status satisfies never
  }
}

function DoPart({ lesson, trackId }: { lesson: Lesson; trackId: TrackId }) {
  if (lesson.do.kind === 'text') return <p>{lesson.do.summary}</p>
  if (lesson.do.kind === 'terminal') {
    const missions = lesson.do.missions.flatMap((id) => findMission(id) ?? [])
    return (
      <>
        <Markdown source={lesson.do.summary} />
        <Suspense fallback={<p>Loading the terminal…</p>}>
          <TerminalMissions missions={missions} newSeed={randomSeed} />
        </Suspense>
      </>
    )
  }
  if (lesson.do.kind === 'simulation') {
    const { tool, scenario: scenarioId, summary } = lesson.do
    switch (tool) {
      case 'decision':
        return <SimulationPart lessonId={lesson.id} scenarioId={scenarioId} summary={summary} />
      case 'path': {
        const set = findPathSet(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {set && <PathExplorer model={INKWELL_PATH} set={set} newSeed={randomSeed} />}
          </>
        )
      }
      case 'slo': {
        const sloScenario = findSloScenario(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {sloScenario && <SloWorkbench scenario={sloScenario} newSeed={randomSeed} />}
          </>
        )
      }
      case 'journeys': {
        const journeyScenario = findJourneyScenario(scenarioId)
        const sliSpecScenario = findSliSpecScenario(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {journeyScenario && <JourneysPlayer scenario={journeyScenario} newSeed={randomSeed} />}
            {sliSpecScenario && <SliSpecPlayer scenario={sliSpecScenario} newSeed={randomSeed} />}
          </>
        )
      }
      case 'postmortem': {
        const postmortemScenario = findPostmortemScenario(scenarioId)
        const reviewScenario = findPostmortemReviewScenario(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {postmortemScenario && (
              <PostmortemPlayer scenario={postmortemScenario} newSeed={randomSeed} />
            )}
            {reviewScenario && (
              <PostmortemReviewPlayer scenario={reviewScenario} newSeed={randomSeed} />
            )}
          </>
        )
      }
      case 'engagement': {
        const engagementScenario = findEngagementScenario(scenarioId)
        const widerJobScenario = findWiderJobScenario(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {engagementScenario && (
              <EngagementPlayer scenario={engagementScenario} newSeed={randomSeed} />
            )}
            {widerJobScenario && (
              <WiderJobPlayer scenario={widerJobScenario} newSeed={randomSeed} />
            )}
          </>
        )
      }
      case 'aisummary': {
        const aiSummaryScenario = findAiSummaryScenario(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {aiSummaryScenario && (
              <AiSummaryPlayer scenario={aiSummaryScenario} newSeed={randomSeed} />
            )}
          </>
        )
      }
      case 'wheel': {
        const wheelScenario = findWheelScenario(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {wheelScenario && (
              <WheelPlayer
                scenarios={[wheelScenario]}
                initialRole={wheelScenario.roles[0]}
                newSeed={randomSeed}
              />
            )}
          </>
        )
      }
      case 'burnrate': {
        const burnRateSet = findBurnRateScenarioSet(scenarioId)
        const burnRateScenario = findBurnRateScenario(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {burnRateSet && <BurnRateProgression set={burnRateSet} newSeed={randomSeed} />}
            {burnRateScenario && (
              <BurnRateSimulator scenario={burnRateScenario} newSeed={randomSeed} />
            )}
          </>
        )
      }
      case 'replicas': {
        const replicaSet = findFailureScenarioSet(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {replicaSet && <FailureModelPlayer set={replicaSet} newSeed={randomSeed} />}
          </>
        )
      }
      case 'capacity': {
        const capacityWorkshop = findCapacityWorkshop(scenarioId)
        const capacityExercise = findCapacityExercise(scenarioId)
        return (
          <>
            <p>{summary}</p>
            {capacityWorkshop && (
              <CapacityWorkshopPlayer workshop={capacityWorkshop} newSeed={randomSeed} />
            )}
            {capacityExercise && (
              <CapacityCalculator exercise={capacityExercise} newSeed={randomSeed} />
            )}
          </>
        )
      }
      default:
        return tool satisfies never
    }
  }
  return (
    <>
      <p className={styles.paragraph}>{lesson.do.summary}</p>
      <div className={styles.actions}>
        <Link appearance="primary" href={playHref(lesson.id, trackId)}>
          Play this lesson
        </Link>
      </div>
      <p className={styles.hint}>
        The game works best on a laptop or desktop. It saves as you go, and a bar at the top brings
        you back here when you're done.
      </p>
    </>
  )
}

/** A decision simulation, played right here. The course validator guarantees the scenario exists. */
function SimulationPart({
  lessonId,
  scenarioId,
  summary,
}: {
  lessonId: string
  scenarioId: string
  summary: string
}) {
  const store = useProgressStore()
  const scenario = findScenario(scenarioId)
  const choice = scenario?.keep
  return (
    <>
      <p>{summary}</p>
      {scenario?.negotiation && (
        <PolicyNegotiation scenario={scenario} negotiation={scenario.negotiation} />
      )}
      {scenario && !scenario.negotiation && (
        <NinesGame
          scenario={scenario}
          storage={browserStorage()}
          onKeep={(value) => {
            if (!choice) return
            const keep: LessonKeep = {
              kind: 'slo',
              sli: choice.sli,
              target: value,
              windowDays: choice.windowDays,
              chosenAt: new Date().toISOString(),
            }
            store.update((current) => setKeep(current, lessonId, keep, new Date()))
          }}
        />
      )}
    </>
  )
}

/** The Keep the learner made in this lesson. */
function Kept({ keep }: { keep: LessonKeep }) {
  const budget = (1 - keep.target) * keep.windowDays * 24 * 60
  return (
    <>
      <p className={styles.kept}>
        <strong>{target(keep.target)}</strong> of {keep.sli.toLowerCase()}, over {keep.windowDays}{' '}
        days.
      </p>
      <p className={styles.hint}>
        That leaves an error budget of about{' '}
        {budget < 1 ? `${Math.round(budget * 60)} seconds` : `${Number(budget.toFixed(1))} minutes`}{' '}
        of full outage in {keep.windowDays} days. Chosen{' '}
        {new Date(keep.chosenAt).toLocaleDateString('en-US', { dateStyle: 'medium' })}. Play the
        game again to change it.
      </p>
    </>
  )
}

function CheckRow({
  text,
  checked,
  onChange,
}: {
  text: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <li className={styles.checkItem}>
      <input
        id={id}
        type="checkbox"
        className={styles.checkbox}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label htmlFor={id}>{text}</label>
    </li>
  )
}
