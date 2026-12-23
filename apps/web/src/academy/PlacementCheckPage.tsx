import { lazy, Suspense, useState } from 'react'
import { useNavigate, useParams } from 'react-router'

import {
  IDLE_PLACEMENT,
  reducePlacement,
  type PlacementEvent,
  type PlacementItem,
} from '@sra/domain/placement'
import { INKWELL_PATH } from '@sra/engine/netpath'
import { findPathSet } from '@sra/engine/netpath/scenarios'
import { findMission } from '@sra/engine/terminal/missions'
import { COURSE, findUnit, placementItems, placementSeed, type PlacementCheck } from '../course'
import { PathPlacement } from '../features/netpath'
import { placeOut } from '../progress/progress'
import { useProgressStore } from '../progress/react'
import { Button, Heading } from '../ui'
import { lessonHref, PLACEMENT_TERMS, unitLabel } from './links'
import { NotFound } from './NotFound'
import styles from './PlacementCheckPage.module.css'
import { RouteLink } from './RouteLink'

const TerminalPlacement = lazy(() =>
  import('../features/terminal').then((module) => ({ default: module.TerminalPlacement }))
)

const NOUNS = { terminal: 'Mission', path: 'Scenario' } as const

function describe(check: PlacementCheck): string {
  const count = placementItems(check).length
  const needed = check.pass === count ? 'all of them' : `${check.pass} of them`
  switch (check.tool) {
    case 'terminal':
      return `${count} of the week's terminal missions, each on a box seeded differently from any the lesson gives you. You need ${needed}.`
    case 'path':
      return `${count} of the week's request-path scenarios, with numbers the lesson never draws. You need ${needed}.`
    default:
      return check satisfies never
  }
}

function Player({
  check,
  item,
  number,
  onResult,
}: {
  check: PlacementCheck
  item: PlacementItem
  number: number
  onResult: (passed: boolean) => void
}) {
  switch (check.tool) {
    case 'terminal': {
      const mission = findMission(item.id)
      return (
        mission && (
          <Suspense fallback={<p>Loading the terminal…</p>}>
            <TerminalPlacement mission={mission} seed={item.seed} onResult={onResult} />
          </Suspense>
        )
      )
    }
    case 'path': {
      const scenario = findPathSet(check.set)?.scenarios.find((s) => s.id === item.id)
      return (
        scenario && (
          <PathPlacement
            model={INKWELL_PATH}
            scenario={scenario}
            seed={item.seed}
            number={number}
            onResult={onResult}
          />
        )
      )
    }
    default:
      return check satisfies never
  }
}

export function PlacementCheckPage() {
  const { unitId = '' } = useParams()
  const store = useProgressStore()
  const navigate = useNavigate()
  const [run, setRun] = useState(IDLE_PLACEMENT)

  const unit = findUnit(COURSE, unitId)
  const track = COURSE.tracks.find((candidate) =>
    candidate.phases.some((phase) => phase.units.some((other) => other === unit))
  )
  const check = unit?.placement
  const lesson = unit?.lessons[0]
  if (!unit || !track || !check || !lesson) return <NotFound />

  const name = unitLabel(unit)
  const lessonLink = lessonHref(lesson.id, track.id)

  const send = (event: PlacementEvent) => {
    const next = reducePlacement(run, event)
    setRun(next)
    if (next.status === 'passed') {
      const lessonIds = unit.lessons.map((each) => each.id)
      store.update((current) => placeOut(current, lessonIds, new Date()))
    }
    if (next.status === 'failed') void navigate(lessonLink, { state: { placement: 'failed' } })
  }
  const start = () =>
    send({
      type: 'started',
      needed: check.pass,
      items: placementItems(check).map((id) => ({ id, seed: placementSeed(Math.random()) })),
    })

  return (
    <article className={styles.page}>
      <header className={styles.header}>
        <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
          <ol>
            <li>
              <RouteLink to={`/course/${track.id}`}>{track.title}</RouteLink>
            </li>
            <li aria-current="page">{name} placement check</li>
          </ol>
        </nav>
        <Heading level={1}>{name} placement check</Heading>
        <p className={styles.summary}>{unit.title}</p>
      </header>

      {run.status === 'idle' && (
        <>
          <p className={styles.paragraph}>
            If you already know this week, show it here and skip it: {describe(check)} You get one
            attempt at each, with no hints and no Show me.
          </p>
          <ul className={styles.list}>
            <li>
              <strong>If you pass:</strong> {PLACEMENT_TERMS} The week shows as placed out, never as
              complete, and you can still play it whenever you like.
            </li>
            <li>
              <strong>If you don't:</strong> it costs nothing. You go to the lesson, which is where
              you would have started anyway.
            </li>
          </ul>
          <div className={styles.actions}>
            <Button onClick={start}>Start the placement check</Button>
            <RouteLink appearance="secondary" to={lessonLink}>
              Go to the lesson instead
            </RouteLink>
          </div>
        </>
      )}

      {run.status === 'playing' && (
        <section className={styles.section} aria-labelledby="placement-item">
          <Heading level={2} id="placement-item">
            {NOUNS[check.tool]} {run.current + 1} of {run.items.length}
          </Heading>
          <p className={styles.paragraph} role="status">
            {run.passed} passed so far. One attempt, no hints. A miss sends you to the lesson.
          </p>
          <Player
            key={run.items[run.current].id}
            check={check}
            item={run.items[run.current]}
            number={run.current + 1}
            onResult={(passed) => send({ type: 'answered', passed })}
          />
        </section>
      )}

      {run.status === 'passed' && (
        <>
          <p className={styles.notice} role="status">
            Passed. {name} is placed out: it counts as done, and your portfolio entry for it stays
            empty.
          </p>
          <p className={styles.paragraph}>
            Placed out is not the same as complete. Play the week any time and mark its lesson
            complete, and complete replaces placed out.
          </p>
          <div className={styles.actions}>
            <RouteLink appearance="primary" to={`/course/${track.id}`}>
              Back to the course map
            </RouteLink>
            <RouteLink appearance="secondary" to="/portfolio">
              View your portfolio
            </RouteLink>
          </div>
        </>
      )}
    </article>
  )
}
