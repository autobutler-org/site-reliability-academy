import { loadOutline } from '@sra/content/outline'
import { formatFileError, type ContentFileError } from '@sra/content/parse'
import {
  actProgress,
  isModuleUnlocked,
  outageNeedsNewVariant,
  standing,
  type Act,
  type Course,
  type Grade,
  type Module,
  type RunsIn,
  type Standing,
} from '@sra/domain/course'
import { assertNever } from '@sra/domain/exhaustive'
import { pipe } from '@sra/domain/fn'
import { match, type Result } from '@sra/domain/result'

import { useSignInUrl } from '../api'
import { useAppState, type AppState } from '../state'
import { Badge, Card, Heading, type BadgeTone } from '../ui'
import styles from './ActsCourseMap.module.css'
import { exerciseHref, lectureHref } from './links'
import { RouteLink } from './RouteLink'

export type CourseMapLearner =
  | { readonly status: 'signed_out' }
  | { readonly status: 'signed_in'; readonly grades: readonly Grade[] }

export type ActsCourseMapProps = {
  readonly course: Course
  readonly learner?: CourseMapLearner
}

export type ActsCourseMapPageProps = {
  readonly outline?: Result<Course, readonly ContentFileError[]>
  readonly learner?: CourseMapLearner
}

type ModuleState =
  | { readonly status: 'preview' }
  | { readonly status: 'passed' }
  | { readonly status: 'unlocked'; readonly needsNewVariant: boolean }
  | { readonly status: 'locked' }

type StatusBadge = {
  readonly label: string
  readonly tone: BadgeTone
}

const SIGNED_OUT: CourseMapLearner = { status: 'signed_out' }

const DEFAULT_OUTLINE: Result<Course, readonly ContentFileError[]> = loadOutline()

const RUNS_IN_LABELS: Readonly<Record<RunsIn, string>> = {
  browser: 'Browser',
  cluster: 'Cluster',
  both: 'Browser and cluster',
}

function plural(count: number, singular: string, pluralWord: string): string {
  return `${count} ${count === 1 ? singular : pluralWord}`
}

function moduleState(course: Course, learner: CourseMapLearner, module: Module): ModuleState {
  switch (learner.status) {
    case 'signed_out':
      return { status: 'preview' }
    case 'signed_in': {
      if (standing(learner.grades, module.outage.id).status === 'passed') {
        return { status: 'passed' }
      }
      if (isModuleUnlocked(course, learner.grades, module.id)) {
        return {
          status: 'unlocked',
          needsNewVariant: outageNeedsNewVariant(learner.grades, module),
        }
      }
      return { status: 'locked' }
    }
    default:
      return assertNever(learner)
  }
}

const MODULE_STATUS_BADGES: Readonly<
  Record<Exclude<ModuleState['status'], 'preview'>, StatusBadge>
> = {
  passed: { label: 'Passed', tone: 'success' },
  unlocked: { label: 'Unlocked', tone: 'accent' },
  locked: { label: 'Locked', tone: 'neutral' },
}

const FINAL_STATUS_BADGES: Readonly<Record<Standing['status'], StatusBadge>> = {
  passed: { label: 'Passed', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  unattempted: { label: 'Not attempted', tone: 'neutral' },
}

function ActSection({
  course,
  act,
  learner,
}: {
  readonly course: Course
  readonly act: Act
  readonly learner: CourseMapLearner
}) {
  const progress = learner.status === 'signed_in' ? actProgress(learner.grades, act) : undefined
  const finalBadge = progress ? FINAL_STATUS_BADGES[progress.final.status] : undefined

  return (
    <section className={styles.act} aria-labelledby={`${act.id}-title`}>
      <div className={styles.actHeader}>
        <Heading level={2} id={`${act.id}-title`}>
          <span className={styles.actNumber}>Act {act.number}:</span> {act.title}
        </Heading>
        <p className={styles.actMeta}>
          {progress
            ? `${progress.modulesPassed} of ${plural(progress.moduleCount, 'module', 'modules')} passed`
            : plural(act.modules.length, 'module', 'modules')}
        </p>
        {progress && (
          <p className={styles.actMeta}>
            <RouteLink to={`/acts/${act.id}/review`}>Act {act.number} review</RouteLink>
          </p>
        )}
      </div>

      {act.modules.length === 0 ? (
        <p className={styles.empty}>No modules in this act yet.</p>
      ) : (
        <ol className={styles.modules}>
          {act.modules.map((module) => {
            const state = moduleState(course, learner, module)
            const badge =
              state.status === 'preview' ? undefined : MODULE_STATUS_BADGES[state.status]

            return (
              <Card as="li" key={module.id}>
                <div className={styles.cardHeader}>
                  <Heading level={3} size="sm">
                    <span className={styles.moduleNumber}>Module {module.number}</span>{' '}
                    {module.title}
                  </Heading>
                  {badge && <Badge tone={badge.tone}>{badge.label}</Badge>}
                </div>
                <dl className={styles.moduleMeta}>
                  <div className={styles.metaRow}>
                    <dt>Runs in</dt>
                    <dd>
                      <Badge>{RUNS_IN_LABELS[module.runsIn]}</Badge>
                    </dd>
                  </div>
                  {module.lectures.length > 0 && (
                    <>
                      <div className={styles.metaRow}>
                        <dt>Lectures</dt>
                        <dd className={styles.lectureGroup}>
                          <span>{plural(module.lectures.length, 'lecture', 'lectures')}</span>
                          <ul className={styles.practiceList}>
                            {module.lectures.map((lecture) => (
                              <li key={lecture.id}>
                                <RouteLink to={lectureHref(lecture.id)}>{lecture.title}</RouteLink>
                              </li>
                            ))}
                          </ul>
                        </dd>
                      </div>
                      <div className={styles.metaRow}>
                        <dt>Practice</dt>
                        <dd>
                          <ul className={styles.practiceList}>
                            {module.lectures.map((lecture) => (
                              <li key={lecture.id}>
                                <RouteLink to={exerciseHref(lecture.exercise.id)}>
                                  {lecture.exercise.title}
                                </RouteLink>
                              </li>
                            ))}
                          </ul>
                        </dd>
                      </div>
                    </>
                  )}
                  <div className={styles.metaRow}>
                    <dt>Outage</dt>
                    <dd>
                      <RouteLink to={exerciseHref(module.outage.id)}>
                        {module.outage.title}
                      </RouteLink>
                      : {module.outage.summary}
                    </dd>
                  </div>
                </dl>
                {state.status === 'unlocked' && state.needsNewVariant && (
                  <p className={styles.retryNote}>
                    Previous outage attempt did not pass. Next attempt uses a new variant.
                  </p>
                )}
              </Card>
            )
          })}
        </ol>
      )}

      <Card>
        <div className={styles.cardHeader}>
          <Heading level={3} size="sm">
            <RouteLink to={exerciseHref(act.final.id)}>{act.final.title}</RouteLink>
          </Heading>
          {finalBadge ? (
            <Badge tone={finalBadge.tone}>{finalBadge.label}</Badge>
          ) : (
            <Badge>Act final</Badge>
          )}
        </div>
      </Card>
    </section>
  )
}

export function ActsCourseMap({ course, learner = SIGNED_OUT }: ActsCourseMapProps) {
  const totalModules = course.acts.reduce((sum, act) => sum + act.modules.length, 0)
  const signInUrl = useSignInUrl()

  return (
    <article className={styles.page}>
      <header className={styles.header}>
        <Heading level={1}>Course map</Heading>
        <p className={styles.lede}>
          {plural(course.acts.length, 'act', 'acts')}, {plural(totalModules, 'module', 'modules')}.
          Pass each module outage to unlock the next module, and pass each act final to unlock the
          next act.
        </p>
        {learner.status === 'signed_out' && (
          <Card role="note">
            <div className={styles.notice}>
              <Badge tone="accent">Preview</Badge>
              <p className={styles.noticeText}>
                {signInUrl === undefined
                  ? 'You are viewing the full course map as a preview. Your grades and unlocked modules appear here once your first exercise is graded.'
                  : 'No learner is signed in. You are viewing the full course map as a preview; sign in to track grades and unlock modules.'}
              </p>
            </div>
          </Card>
        )}
      </header>

      {course.acts.map((act) => (
        <ActSection key={act.id} course={course} act={act} learner={learner} />
      ))}
    </article>
  )
}

function learnerOf(state: AppState): CourseMapLearner {
  return state.session.status === 'signed_in' || state.grades.length > 0
    ? { status: 'signed_in', grades: state.grades }
    : SIGNED_OUT
}

export function ActsCourseMapPage({
  outline = DEFAULT_OUTLINE,
  learner: givenLearner,
}: ActsCourseMapPageProps = {}) {
  const state = useAppState()
  const learner = givenLearner ?? learnerOf(state)

  return pipe(
    outline,
    match({
      ok: (course) => <ActsCourseMap course={course} learner={learner} />,
      err: (errors) => (
        <article className={styles.page}>
          <Heading level={1}>Course map</Heading>
          <Card role="alert">
            <Heading level={2} size="md">
              Could not load the course outline
            </Heading>
            <ul className={styles.errorList}>
              {errors.map((issue, index) => (
                <li key={`${issue.file}:${issue.field}:${index}`}>{formatFileError(issue)}</li>
              ))}
            </ul>
          </Card>
        </article>
      ),
    })
  )
}
