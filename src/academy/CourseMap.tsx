import { Link, Navigate, NavLink, useParams } from 'react-router'

import { COURSE, findTrack, type TrackId, type Unit } from '../course'
import { groupStatus, lessonStatus, type LessonStatus } from '../progress/progress'
import { lessonHref, PLACEMENT_TERMS, placementHref, unitLabel } from './links'
import { ReadingList, StatusMark, TierBadges } from './parts'
import { PolicyNotice } from './PolicyNotice'
import { useProgress } from '../progress/react'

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
        <p className="unit-meta">
          <strong>Placed out.</strong> This week counts as done, and your portfolio entry for it
          stays empty. You can still play it.
        </p>
      )
    case 'not-started':
    case 'in-progress':
      return (
        <p className="unit-meta">
          Already know this?{' '}
          <Link to={placementHref(unit.id, trackId)}>
            Take the {unitLabel(unit).toLowerCase()} placement check
          </Link>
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
    <article className="course-map">
      <nav aria-label="Tracks" className="track-switch">
        {COURSE.tracks.map((candidate) => (
          <NavLink key={candidate.id} to={`/course/${candidate.id}`}>
            {candidate.title}
          </NavLink>
        ))}
      </nav>

      <h1>{track.title}</h1>
      <dl className="track-facts">
        <div>
          <dt>For</dt>
          <dd>{track.audience}</dd>
        </div>
        <div>
          <dt>Length</dt>
          <dd>{track.length}</dd>
        </div>
        <div>
          <dt>Runs in</dt>
          <dd>{track.runsIn}</dd>
        </div>
      </dl>

      <details className="outcomes">
        <summary>What you'll be able to do</summary>
        <ul>
          {track.outcomes.map((outcome) => (
            <li key={outcome}>{outcome}</li>
          ))}
        </ul>
      </details>

      {track.notice && <PolicyNotice notice={track.notice} level={2} />}

      {track.phases.map((phase) => {
        const showPhaseHeading = track.phases.length > 1
        const lessons = phase.units.flatMap((unit) => unit.lessons)
        return (
          <section key={phase.id} className="phase" aria-labelledby={`${phase.id}-title`}>
            <h2
              id={`${phase.id}-title`}
              className={showPhaseHeading ? undefined : 'visually-hidden'}
            >
              {showPhaseHeading && <span className="phase-span">{phase.span}</span>}
              {phase.title}
              {lessons.length > 0 && <StatusMark status={groupStatus(progress, lessons)} />}
            </h2>
            <p className="phase-summary">
              {phase.summary} <TierBadges tiers={phase.tiers} />
            </p>
            {phase.culture && (
              <p className="culture">
                <strong>Culture thread:</strong> {phase.culture}
              </p>
            )}

            {phase.notice && <PolicyNotice notice={phase.notice} level={3} />}

            <ol className="units">
              {phase.units.map((unit) => (
                <li key={unit.id} className="unit">
                  <h3>
                    <span className="unit-label">{unitLabel(unit)}</span> {unit.title}
                  </h3>
                  <p className="unit-meta">
                    {unit.activity}. <TierBadges tiers={unit.tiers} />
                  </p>
                  {unit.artifact && (
                    <p className="unit-meta">
                      <strong>You keep:</strong> {unit.artifact}
                    </p>
                  )}
                  {unit.reading && unit.reading.length > 0 && (
                    <div className="unit-reading">
                      <p className="unit-meta">
                        <strong>Reading:</strong>
                      </p>
                      <ReadingList items={unit.reading} />
                    </div>
                  )}
                  {unit.lessons.length === 0 ? (
                    <p className="coming-soon">Coming soon</p>
                  ) : (
                    <ul className="lessons">
                      {unit.lessons.map((lesson) => (
                        <li key={lesson.id}>
                          <StatusMark status={lessonStatus(progress, lesson.id)} />
                          <Link to={lessonHref(lesson.id, track.id)}>{lesson.title}</Link>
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
                </li>
              ))}
            </ol>
          </section>
        )
      })}
    </article>
  )
}
