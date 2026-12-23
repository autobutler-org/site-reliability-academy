import { Navigate, NavLink, useParams } from 'react-router'

import { COURSE, findTrack, type TrackId, type Unit } from '../course'
import { groupStatus, lessonStatus, type LessonStatus } from '../progress/progress'
import { useProgress } from '../progress/react'
import { Card, Heading } from '../ui'
import styles from './CourseMap.module.css'
import { lessonHref, PLACEMENT_TERMS, placementHref, unitLabel } from './links'
import { ReadingList, StatusMark, TierBadges } from './parts'
import { PolicyNotice } from './PolicyNotice'
import { RouteLink } from './RouteLink'

function PlacementLine({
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
        <p className={styles.unitMeta}>
          <strong>Placed out.</strong> This week counts as done, and your portfolio entry for it
          stays empty. You can still play it.
        </p>
      )
    case 'not-started':
    case 'in-progress':
      return (
        <p className={styles.unitMeta}>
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

/** `#/course/:trackId`: the whole track, phase by phase, with the learner's progress (#42). */
export function CourseMap() {
  const { trackId = '' } = useParams()
  const progress = useProgress()
  const track = findTrack(COURSE, trackId)
  if (!track) return <Navigate to="/course/practitioner" replace />

  return (
    <article className={styles.page}>
      <header className={styles.header}>
        <nav aria-label="Tracks" className={styles.trackSwitch}>
          {COURSE.tracks.map((candidate) => (
            <NavLink key={candidate.id} to={`/course/${candidate.id}`} className={styles.trackLink}>
              {candidate.title}
            </NavLink>
          ))}
        </nav>

        <Heading level={1}>{track.title}</Heading>
        <dl className={styles.trackFacts}>
          <div className={styles.factRow}>
            <dt>For</dt>
            <dd>{track.audience}</dd>
          </div>
          <div className={styles.factRow}>
            <dt>Length</dt>
            <dd>{track.length}</dd>
          </div>
          <div className={styles.factRow}>
            <dt>Runs in</dt>
            <dd>{track.runsIn}</dd>
          </div>
        </dl>

        <details className={styles.outcomes}>
          <summary>What you'll be able to do</summary>
          <ul className={styles.outcomesList}>
            {track.outcomes.map((outcome) => (
              <li key={outcome}>{outcome}</li>
            ))}
          </ul>
        </details>
      </header>

      {track.notice && <PolicyNotice notice={track.notice} level={2} />}

      {track.phases.map((phase) => {
        const showPhaseHeading = track.phases.length > 1
        const lessons = phase.units.flatMap((unit) => unit.lessons)
        return (
          <section key={phase.id} className={styles.phase} aria-labelledby={`${phase.id}-title`}>
            {showPhaseHeading ? (
              <Heading level={2} id={`${phase.id}-title`}>
                <span className={styles.phaseTitle}>
                  <span className={styles.phaseSpan}>{phase.span}</span>
                  <span>{phase.title}</span>
                  {lessons.length > 0 && <StatusMark status={groupStatus(progress, lessons)} />}
                </span>
              </Heading>
            ) : (
              <h2 id={`${phase.id}-title`} className={styles.visuallyHidden}>
                {phase.title}
                {lessons.length > 0 && <StatusMark status={groupStatus(progress, lessons)} />}
              </h2>
            )}
            <p className={styles.phaseSummary}>
              {phase.summary} <TierBadges tiers={phase.tiers} />
            </p>
            {phase.culture && (
              <p className={styles.culture}>
                <strong>Culture thread:</strong> {phase.culture}
              </p>
            )}

            {phase.notice && <PolicyNotice notice={phase.notice} level={3} />}

            <ol className={styles.units}>
              {phase.units.map((unit) => (
                <Card as="li" key={unit.id}>
                  <div className={styles.unitContent}>
                    <Heading level={3} size="sm">
                      <span className={styles.unitLabel}>{unitLabel(unit)}</span> {unit.title}
                    </Heading>
                    <p className={styles.unitMeta}>
                      {unit.activity}. <TierBadges tiers={unit.tiers} />
                    </p>
                    {unit.artifact && (
                      <p className={styles.unitMeta}>
                        <strong>You keep:</strong> {unit.artifact}
                      </p>
                    )}
                    {unit.reading && unit.reading.length > 0 && (
                      <div className={styles.unitReading}>
                        <p className={styles.unitMeta}>
                          <strong>Reading:</strong>
                        </p>
                        <ReadingList items={unit.reading} />
                      </div>
                    )}
                    {unit.lessons.length === 0 ? (
                      <p className={styles.comingSoon}>Coming soon</p>
                    ) : (
                      <ul className={styles.lessons}>
                        {unit.lessons.map((lesson) => (
                          <li key={lesson.id} className={styles.lessonRow}>
                            <StatusMark status={lessonStatus(progress, lesson.id)} />
                            <RouteLink to={lessonHref(lesson.id, track.id)}>
                              {lesson.title}
                            </RouteLink>
                          </li>
                        ))}
                      </ul>
                    )}
                    {unit.placement && (
                      <PlacementLine
                        unit={unit}
                        trackId={track.id}
                        status={groupStatus(progress, unit.lessons)}
                      />
                    )}
                  </div>
                </Card>
              ))}
            </ol>
          </section>
        )
      })}
    </article>
  )
}
