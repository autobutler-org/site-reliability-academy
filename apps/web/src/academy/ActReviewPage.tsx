import { useCallback, useEffect, useReducer } from 'react'
import { useParams } from 'react-router'

import { loadOutline } from '@sra/content/outline'
import { formatFileError, type ContentFileError } from '@sra/content/parse'
import type {
  ActId,
  ActReviewSummary,
  ApiError,
  ErrorBudgetScore,
  ExerciseId,
  ForkConnection,
  GradeComponent,
  GradeRecord,
} from '@sra/domain/contract'
import type { Act, Course } from '@sra/domain/course'
import { assertNever } from '@sra/domain/exhaustive'
import type { FavorOutcome, FavorRecord } from '@sra/domain/favors'
import type { Result } from '@sra/domain/result'

import { useApi, useSignInUrl, type ApiClient } from '../api'
import { Badge, Button, Card, Heading, Link, Table } from '../ui'
import styles from './ActReviewPage.module.css'
import { RouteLink } from './RouteLink'

type ReviewData = {
  readonly summary: ActReviewSummary
  readonly grades: readonly GradeRecord[]
  readonly favors: readonly FavorRecord[]
  readonly fork: ForkConnection
}

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly data: ReviewData }
  | { readonly status: 'failed'; readonly error: ApiError }

type ReviewState = {
  readonly actId: ActId | undefined
  readonly load: LoadState
}

type ReviewEvent =
  | { readonly type: 'requested'; readonly actId: ActId }
  | { readonly type: 'loaded'; readonly actId: ActId; readonly data: ReviewData }
  | { readonly type: 'failed'; readonly actId: ActId; readonly error: ApiError }

const LOADING: LoadState = { status: 'loading' }

const INITIAL_STATE: ReviewState = { actId: undefined, load: LOADING }

const update = (state: ReviewState, event: ReviewEvent): ReviewState => {
  switch (event.type) {
    case 'requested':
      return { actId: event.actId, load: LOADING }
    case 'loaded':
      return event.actId === state.actId
        ? { ...state, load: { status: 'loaded', data: event.data } }
        : state
    case 'failed':
      return event.actId === state.actId
        ? { ...state, load: { status: 'failed', error: event.error } }
        : state
    default:
      return assertNever(event)
  }
}

const fetchReview = async (api: ApiClient, actId: ActId): Promise<Result<ReviewData, ApiError>> => {
  const [summary, grades, favors, session] = await Promise.all([
    api.getActReview(actId),
    api.listGradeRecords(),
    api.listFavors(),
    api.getSession(),
  ])
  if (summary.kind === 'err') return summary
  if (grades.kind === 'err') return grades
  if (favors.kind === 'err') return favors
  if (session.kind === 'err') return session
  return {
    kind: 'ok',
    value: {
      summary: summary.value,
      grades: grades.value.grades,
      favors: favors.value.favors,
      fork: session.value.fork,
    },
  }
}

function useActReview(api: ApiClient, actId: ActId): { load: LoadState; reload: () => void } {
  const [state, dispatch] = useReducer(update, INITIAL_STATE)

  const reload = useCallback(() => {
    dispatch({ type: 'requested', actId })
    void fetchReview(api, actId).then((result) => {
      dispatch(
        result.kind === 'ok'
          ? { type: 'loaded', actId, data: result.value }
          : { type: 'failed', actId, error: result.error }
      )
    })
  }, [api, actId])

  useEffect(reload, [reload])

  return { load: state.actId === actId ? state.load : LOADING, reload }
}

const plural = (count: number, singular: string, pluralWord: string): string =>
  `${count} ${count === 1 ? singular : pluralWord}`

const formatDuration = (ms: number): string => {
  const totalSeconds = Math.round(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes === 0) return `${seconds} s`
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`
}

const formatPercent = (percent: number): string => `${Number(percent.toFixed(1))}%`

const formatDate = (at: number): string =>
  `${new Date(at).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })} (UTC)`

type Measure = {
  readonly pick: (score: ErrorBudgetScore) => number
  readonly format: (size: number) => string
  readonly lower: string
  readonly higher: string
}

const TIME_TO_DETECT: Measure = {
  pick: (score) => score.timeToDetectMs,
  format: formatDuration,
  lower: 'faster',
  higher: 'slower',
}

const TIME_TO_MITIGATE: Measure = { ...TIME_TO_DETECT, pick: (score) => score.timeToMitigateMs }

const BUDGET_SPENT: Measure = {
  pick: (score) => score.budgetSpentPercent,
  format: formatPercent,
  lower: 'less',
  higher: 'more',
}

const describeChange = (
  measure: Measure,
  score: ErrorBudgetScore,
  previous: ErrorBudgetScore | undefined
): string => {
  if (previous === undefined) return 'Your first attempt'
  const delta = measure.pick(score) - measure.pick(previous)
  if (delta === 0) return 'Same as your previous attempt'
  return `${measure.format(Math.abs(delta))} ${delta < 0 ? measure.lower : measure.higher} than your previous attempt`
}

const exerciseTitles = (act: Act): ReadonlyMap<ExerciseId, string> =>
  new Map([
    ...act.modules.flatMap((module) => [
      ...module.lectures.map((lecture) => [lecture.exercise.id, lecture.exercise.title] as const),
      [module.outage.id, module.outage.title] as const,
    ]),
    [act.final.id, act.final.title] as const,
  ])

type ActRecord = {
  readonly record: GradeRecord
  readonly title: string
}

const recordsInAct = (act: Act, grades: readonly GradeRecord[]): readonly ActRecord[] => {
  const titles = exerciseTitles(act)
  return grades
    .flatMap((record) => {
      const title = 'exerciseId' in record ? titles.get(record.exerciseId) : undefined
      return title === undefined ? [] : [{ record, title }]
    })
    .sort((a, b) => a.record.gradedAt - b.record.gradedAt)
}

type OutageAttempt = ActRecord & { readonly score: ErrorBudgetScore }

const outageAttempts = (records: readonly ActRecord[]): readonly OutageAttempt[] =>
  records.flatMap((entry) =>
    entry.record.errorBudget === undefined ? [] : [{ ...entry, score: entry.record.errorBudget }]
  )

const OUTCOME_LABELS = { passed: 'Passed', failed: 'Did not pass' } as const

function Metrics({ summary }: { readonly summary: ActReviewSummary }) {
  if (summary.outagesReviewed === 0) {
    return (
      <p className={styles.paragraph}>
        No graded outages in this act yet. Your numbers appear here after your first one.
      </p>
    )
  }
  const metrics = [
    { term: 'Outages reviewed', value: `${summary.outagesReviewed}` },
    { term: 'Mean time to detect', value: formatDuration(summary.meanTimeToDetectMs) },
    { term: 'Mean time to mitigate', value: formatDuration(summary.meanTimeToMitigateMs) },
    { term: 'Pages taken', value: `${summary.pagesTaken}` },
    { term: 'Error budget spent', value: formatPercent(summary.budgetSpentPercent) },
    { term: 'Toil hours', value: plural(summary.toilHours, 'hour', 'hours') },
  ]
  return (
    <dl className={styles.metrics}>
      {metrics.map((metric) => (
        <div key={metric.term} className={styles.metric}>
          <dt>{metric.term}</dt>
          <dd>{metric.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Measured({
  measure,
  score,
  previous,
}: {
  readonly measure: Measure
  readonly score: ErrorBudgetScore
  readonly previous: ErrorBudgetScore | undefined
}) {
  return (
    <>
      {measure.format(measure.pick(score))}
      <span className={styles.change}>{describeChange(measure, score, previous)}</span>
    </>
  )
}

function Progression({ attempts }: { readonly attempts: readonly OutageAttempt[] }) {
  if (attempts.length === 0) {
    return (
      <p className={styles.paragraph}>
        Nothing to compare yet. Each graded outage in this act adds a row, measured against the one
        you did before it.
      </p>
    )
  }
  return (
    <Table
      caption="Your outage attempts in this act, oldest first, each compared with your previous attempt"
      rowHeader="attempt"
      columns={[
        { id: 'attempt', header: 'Attempt' },
        { id: 'outage', header: 'Outage' },
        { id: 'result', header: 'Result' },
        { id: 'detect', header: 'Time to detect' },
        { id: 'mitigate', header: 'Time to mitigate' },
        { id: 'budget', header: 'Error budget spent' },
      ]}
      rows={attempts.map(({ record, title, score }, index) => {
        const previous = attempts[index - 1]?.score
        return {
          id: `${record.gradedAt}-${index}`,
          cells: {
            attempt: `${index + 1}, ${formatDate(record.gradedAt)}`,
            outage: title,
            result: OUTCOME_LABELS[record.outcome],
            detect: <Measured measure={TIME_TO_DETECT} score={score} previous={previous} />,
            mitigate: <Measured measure={TIME_TO_MITIGATE} score={score} previous={previous} />,
            budget: <Measured measure={BUDGET_SPENT} score={score} previous={previous} />,
          },
        }
      })}
    />
  )
}

const ARTIFACT_LABELS: Readonly<Record<GradeComponent, string>> = {
  postmortem: 'Postmortem',
  prevention: 'Prevention build',
  outage: 'Outage response',
  exercise: 'Exercise work',
  lecture_quiz: 'Lecture quiz',
}

function Artifacts({
  records,
  fork,
}: {
  readonly records: readonly ActRecord[]
  readonly fork: ForkConnection
}) {
  const committed = records.flatMap(({ record, title }) =>
    record.commitSha === undefined ? [] : [{ record, title, commitSha: record.commitSha }]
  )
  return (
    <>
      {committed.length === 0 ? (
        <p className={styles.paragraph}>
          No commit-backed artifacts for this act yet. Postmortems, runbooks and prevention builds
          you commit to your repository appear here once they are graded.
        </p>
      ) : (
        <ul className={styles.artifacts} aria-label="Commit-backed artifacts">
          {committed.map(({ record, title, commitSha }, index) => (
            <li key={`${commitSha}-${index}`} className={styles.artifact}>
              <span className={styles.artifactKind}>{ARTIFACT_LABELS[record.component]}</span>
              <span>{title}</span>
              {fork.status === 'connected' ? (
                <Link href={`https://github.com/${fork.repo}/commit/${commitSha}`} external>
                  Commit <span className={styles.mono}>{commitSha.slice(0, 7)}</span>
                </Link>
              ) : (
                <span>
                  Commit <span className={styles.mono}>{commitSha.slice(0, 7)}</span>
                </span>
              )}
              <span className={styles.detail}>{formatDate(record.gradedAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.paragraph}>
        <RouteLink to="/portfolio">Open your portfolio</RouteLink> for the artifacts you keep from
        the tracks.
      </p>
    </>
  )
}

const FAVOR_OUTCOMES: Readonly<
  Record<FavorOutcome, { readonly label: string; readonly meaning: string }>
> = {
  taught: {
    label: 'Taught',
    meaning: 'You showed a coworker how to do it themselves, so the next ask does not need you.',
  },
  helped: {
    label: 'Helped',
    meaning: 'You did what was asked.',
  },
  declined_well: {
    label: 'Declined well',
    meaning:
      'You said no with a reason or a pointer to where they could get help. That is a good outcome: protecting your focus is an SRE skill.',
  },
  ignored: {
    label: 'Ignored',
    meaning:
      'The ask went unanswered. Nothing is held against you; a short no with a pointer is kinder to the coworker next time.',
  },
}

const FAVOR_ORDER: readonly FavorOutcome[] = ['taught', 'helped', 'declined_well', 'ignored']

function Favors({ favors }: { readonly favors: readonly FavorRecord[] }) {
  return (
    <section className={styles.section} aria-labelledby="act-review-favors">
      <div className={styles.sectionHeader}>
        <Heading level={2} id="act-review-favors">
          Coworker favors
        </Heading>
        <Badge>Private</Badge>
        <Badge>Not graded</Badge>
      </div>
      <Card role="note">
        <p className={styles.paragraph}>
          Favors are optional asks from coworkers, recorded across the whole course. They never
          affect your grades or what unlocks, and they are not part of the numbers above. Only you
          see this record unless you choose to share it.
        </p>
      </Card>
      <dl className={styles.outcomes}>
        {FAVOR_ORDER.map((outcome) => (
          <div key={outcome} className={styles.outcome}>
            <dt>{FAVOR_OUTCOMES[outcome].label}</dt>
            <dd>
              <span className={styles.count}>
                {plural(
                  favors.filter((favor) => favor.outcome === outcome).length,
                  'favor',
                  'favors'
                )}
              </span>
              <span className={styles.detail}>{FAVOR_OUTCOMES[outcome].meaning}</span>
            </dd>
          </div>
        ))}
      </dl>
      {favors.length === 0 ? (
        <p className={styles.paragraph}>No favors recorded yet.</p>
      ) : (
        <Table
          caption="Your favor record, oldest first"
          rowHeader="ask"
          columns={[
            { id: 'ask', header: 'Ask' },
            { id: 'outcome', header: 'Outcome' },
            { id: 'recorded', header: 'Recorded' },
          ]}
          rows={[...favors]
            .sort((a, b) => a.recordedAt - b.recordedAt)
            .map((favor) => ({
              id: favor.id,
              cells: {
                ask: favor.ask,
                outcome: FAVOR_OUTCOMES[favor.outcome].label,
                recorded: formatDate(favor.recordedAt),
              },
            }))}
        />
      )}
    </section>
  )
}

function Review({ act, data }: { readonly act: Act; readonly data: ReviewData }) {
  const records = recordsInAct(act, data.grades)
  return (
    <>
      <section className={styles.section} aria-labelledby="act-review-metrics">
        <Heading level={2} id="act-review-metrics">
          Your reliability numbers
        </Heading>
        <Metrics summary={data.summary} />
      </section>
      <section className={styles.section} aria-labelledby="act-review-progression">
        <Heading level={2} id="act-review-progression">
          Your progression
        </Heading>
        <p className={styles.paragraph}>
          Each attempt is measured only against your own earlier attempts. Nobody else&apos;s
          numbers are shown, and yours are shown to nobody else.
        </p>
        <Progression attempts={outageAttempts(records)} />
      </section>
      <section className={styles.section} aria-labelledby="act-review-artifacts">
        <Heading level={2} id="act-review-artifacts">
          Portfolio artifacts
        </Heading>
        <Artifacts records={records} fork={data.fork} />
      </section>
      <Favors favors={data.favors} />
    </>
  )
}

function LoadFailure({
  error,
  onRetry,
}: {
  readonly error: ApiError
  readonly onRetry: () => void
}) {
  const signInUrl = useSignInUrl()
  if (error.code === 'unauthorized') {
    return (
      <Card role="note">
        <p className={styles.paragraph}>
          Your act review is private to you, so it needs you to be signed in.
          {signInUrl !== undefined && (
            <>
              {' '}
              <Link href={signInUrl}>Sign in with GitHub</Link>
            </>
          )}
        </p>
      </Card>
    )
  }
  return (
    <>
      <p role="alert" className={styles.error}>
        Your act review could not be loaded: {error.message}
      </p>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </>
  )
}

function ActReview({ act }: { readonly act: Act }) {
  const { load, reload } = useActReview(useApi(), act.id)
  return (
    <article className={styles.page}>
      <header className={styles.header}>
        <Heading level={1}>
          Act {act.number} review: {act.title}
        </Heading>
        <p className={styles.lede}>
          Your own operational numbers for this act, the work you committed, and how each attempt
          compares with the ones you made before it.
        </p>
      </header>
      {load.status === 'loading' && (
        <p role="status" className={styles.paragraph}>
          Loading your act review…
        </p>
      )}
      {load.status === 'failed' && <LoadFailure error={load.error} onRetry={reload} />}
      {load.status === 'loaded' && <Review act={act} data={load.data} />}
      <p className={styles.paragraph}>
        <RouteLink to="/acts">Back to the course map</RouteLink>
      </p>
    </article>
  )
}

export type ActReviewPageProps = {
  readonly outline?: Result<Course, readonly ContentFileError[]>
}

const DEFAULT_OUTLINE: Result<Course, readonly ContentFileError[]> = loadOutline()

export function ActReviewPage({ outline = DEFAULT_OUTLINE }: ActReviewPageProps = {}) {
  const { actId } = useParams()

  if (outline.kind === 'err') {
    return (
      <article className={styles.page}>
        <Heading level={1}>Act review</Heading>
        <Card role="alert">
          <Heading level={2} size="md">
            Could not load the course outline
          </Heading>
          <ul className={styles.errorList}>
            {outline.error.map((issue, index) => (
              <li key={`${issue.file}:${issue.field}:${index}`}>{formatFileError(issue)}</li>
            ))}
          </ul>
        </Card>
      </article>
    )
  }

  const act = outline.value.acts.find((candidate) => candidate.id === actId)
  if (act === undefined) {
    return (
      <article className={styles.page}>
        <Heading level={1}>Act not found</Heading>
        <p className={styles.paragraph}>
          No act has that address. The <RouteLink to="/acts">course map</RouteLink> lists every act.
        </p>
      </article>
    )
  }

  return <ActReview act={act} />
}
