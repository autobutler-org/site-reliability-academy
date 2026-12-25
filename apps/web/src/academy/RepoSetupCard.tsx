import { useCallback, useEffect, useReducer, useRef } from 'react'

import type {
  ApiError,
  FavorOutcome,
  FavorRecord,
  GradeComponent,
  GradeRecord,
} from '@sra/domain/contract'
import { assertNever } from '@sra/domain/exhaustive'

import { useApi, type ApiClient } from '../api'
import {
  Badge,
  Button,
  Card,
  Heading,
  Link,
  Table,
  type BadgeTone,
  type TableColumn,
  type TableRow,
} from '../ui'
import styles from './RepoSetupCard.module.css'
import { defaultNow, useClock } from './useClock'

type SubFeedState<T> =
  | { readonly status: 'loaded'; readonly items: readonly T[] }
  | { readonly status: 'failed'; readonly error: ApiError }

type RepoSetupState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly error: ApiError }
  | { readonly status: 'not_connected' }
  | {
      readonly status: 'connected'
      readonly repo: string
      readonly lastSyncedAt: number
      readonly grades: SubFeedState<GradeRecord>
      readonly favors: SubFeedState<FavorRecord>
      readonly refreshing: boolean
    }

type RepoSetupEvent =
  | { readonly type: 'load_requested' }
  | { readonly type: 'load_failed'; readonly error: ApiError }
  | { readonly type: 'loaded_not_connected' }
  | {
      readonly type: 'loaded_connected'
      readonly repo: string
      readonly lastSyncedAt: number
      readonly grades: SubFeedState<GradeRecord>
      readonly favors: SubFeedState<FavorRecord>
    }

const INITIAL_STATE: RepoSetupState = { status: 'loading' }

const update = (state: RepoSetupState, event: RepoSetupEvent): RepoSetupState => {
  switch (event.type) {
    case 'load_requested':
      return state.status === 'connected' ? { ...state, refreshing: true } : { status: 'loading' }
    case 'load_failed':
      return { status: 'failed', error: event.error }
    case 'loaded_not_connected':
      return { status: 'not_connected' }
    case 'loaded_connected':
      return {
        status: 'connected',
        repo: event.repo,
        lastSyncedAt: event.lastSyncedAt,
        grades: event.grades,
        favors: event.favors,
        refreshing: false,
      }
    default:
      return assertNever(event)
  }
}

function useRepoSetup(api: ApiClient) {
  const [state, dispatch] = useReducer(update, INITIAL_STATE)
  const requestIdRef = useRef(0)

  const load = useCallback(async () => {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId

    const sessionResult = await api.getSession()
    if (requestIdRef.current !== requestId) return
    if (sessionResult.kind === 'err') {
      dispatch({ type: 'load_failed', error: sessionResult.error })
      return
    }

    const { fork } = sessionResult.value
    switch (fork.status) {
      case 'not_connected':
        dispatch({ type: 'loaded_not_connected' })
        return
      case 'connected': {
        const [gradesResult, favorsResult] = await Promise.all([
          api.listGradeRecords(),
          api.listFavors(),
        ])
        if (requestIdRef.current !== requestId) return
        dispatch({
          type: 'loaded_connected',
          repo: fork.repo,
          lastSyncedAt: fork.lastSyncedAt,
          grades:
            gradesResult.kind === 'ok'
              ? { status: 'loaded', items: gradesResult.value.grades }
              : { status: 'failed', error: gradesResult.error },
          favors:
            favorsResult.kind === 'ok'
              ? { status: 'loaded', items: favorsResult.value.favors }
              : { status: 'failed', error: favorsResult.error },
        })
        return
      }
      default:
        return assertNever(fork)
    }
  }, [api])

  useEffect(() => {
    void load()
    return () => {
      requestIdRef.current += 1
    }
  }, [load])

  const reload = () => {
    dispatch({ type: 'load_requested' })
    void load()
  }

  return { state, reload }
}

const MS_PER_MINUTE = 60_000
const MS_PER_HOUR = 60 * MS_PER_MINUTE
const MS_PER_DAY = 24 * MS_PER_HOUR

const formatUtcTimestamp = (at: number): string =>
  `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC`

const formatRelativeTime = (at: number, now: number): string => {
  const deltaMs = now - at
  if (deltaMs < MS_PER_MINUTE) return 'just now'
  if (deltaMs < MS_PER_HOUR) {
    const minutes = Math.floor(deltaMs / MS_PER_MINUTE)
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`
  }
  if (deltaMs < MS_PER_DAY) {
    const hours = Math.floor(deltaMs / MS_PER_HOUR)
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  }
  const days = Math.floor(deltaMs / MS_PER_DAY)
  return `${days} ${days === 1 ? 'day' : 'days'} ago`
}

const formatComponentLabel = (component: GradeComponent): string => {
  switch (component) {
    case 'lecture_quiz':
      return 'Lecture quiz'
    case 'exercise':
      return 'Exercise'
    case 'outage':
      return 'Outage'
    case 'postmortem':
      return 'Postmortem'
    case 'prevention':
      return 'Prevention'
    default:
      return assertNever(component)
  }
}

const gradeTargetId = (record: GradeRecord): string => {
  switch (record.component) {
    case 'lecture_quiz':
      return record.lectureId
    case 'exercise':
    case 'outage':
    case 'postmortem':
    case 'prevention':
      return record.exerciseId
    default:
      return assertNever(record)
  }
}

const favorOutcomeBadge = (
  outcome: FavorOutcome
): { readonly label: string; readonly tone: BadgeTone } => {
  switch (outcome) {
    case 'helped':
      return { label: 'Helped', tone: 'success' }
    case 'taught':
      return { label: 'Taught', tone: 'success' }
    case 'declined_well':
      return { label: 'Declined well', tone: 'neutral' }
    case 'ignored':
      return { label: 'Ignored', tone: 'accent' }
    default:
      return assertNever(outcome)
  }
}

const statusBadge = (
  state: RepoSetupState
): { readonly label: string; readonly tone: BadgeTone } => {
  switch (state.status) {
    case 'loading':
      return { label: 'Checking', tone: 'neutral' }
    case 'failed':
      return { label: 'Unavailable', tone: 'danger' }
    case 'not_connected':
      return { label: 'Not connected', tone: 'neutral' }
    case 'connected':
      return { label: 'Connected', tone: 'success' }
    default:
      return assertNever(state)
  }
}

const GRADE_COLUMNS: readonly TableColumn[] = [
  { id: 'work', header: 'Work' },
  { id: 'commit', header: 'Commit' },
  { id: 'outcome', header: 'Outcome' },
  { id: 'gradedAt', header: 'Graded' },
]

const FAVOR_COLUMNS: readonly TableColumn[] = [
  { id: 'coworker', header: 'Coworker' },
  { id: 'request', header: 'Request' },
  { id: 'outcome', header: 'Outcome' },
  { id: 'recordedAt', header: 'Recorded' },
]

function SyncTimestamp({ at, now }: { readonly at: number; readonly now: number }) {
  return (
    <time dateTime={new Date(at).toISOString()}>
      {formatRelativeTime(at, now)} ({formatUtcTimestamp(at)})
    </time>
  )
}

function Walkthrough({
  templateRepoUrl,
  githubAppInstallUrl,
}: {
  readonly templateRepoUrl: string | undefined
  readonly githubAppInstallUrl: string | undefined
}) {
  return (
    <div className={styles.subsection}>
      <p className={styles.paragraph}>
        Connect your copy of <code className={styles.mono}>sre-academy-template</code> so the
        academy can track timer syncs, commit-linked grades, incoming coworker PRs, and scripted
        customer tickets.
      </p>
      <ol className={styles.steps}>
        <li>
          Create your own copy of <code className={styles.mono}>sre-academy-template</code> on
          GitHub. Fork it for a public repository, or create a private repository copy from the
          template instead of forking (GitHub does not allow private forks of public repositories).
        </li>
        <li>
          Install the academy GitHub App on that single repository only so it can read commits and
          open issues and pull requests.
        </li>
        <li>Return here and refresh status once the installation finishes.</li>
      </ol>
      {(templateRepoUrl !== undefined || githubAppInstallUrl !== undefined) && (
        <div className={styles.actions}>
          {templateRepoUrl !== undefined && (
            <Link href={templateRepoUrl} appearance="secondary" external>
              Open sre-academy-template
            </Link>
          )}
          {githubAppInstallUrl !== undefined && (
            <Link href={githubAppInstallUrl} appearance="primary" external>
              Install academy GitHub App
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

function PermissionScope() {
  return (
    <div className={styles.permissions}>
      <Heading level={3} size="sm">
        GitHub App permissions
      </Heading>
      <p className={styles.detail}>
        The academy GitHub App reads your connected repository and opens issues and pull requests
        only — never cloud credentials, kubeconfigs, or AI keys. This site never asks for, accepts,
        or stores a GitHub token, cloud credential, kubeconfig, or AI key.
      </p>
    </div>
  )
}

function CommitGradesSection({
  grades,
  now,
}: {
  readonly grades: SubFeedState<GradeRecord>
  readonly now: number
}) {
  if (grades.status === 'failed') {
    return (
      <div className={styles.subsection}>
        <Heading level={3} size="sm">
          Recent commit-linked grades
        </Heading>
        <p role="alert" className={styles.error}>
          Commit-linked grades could not be loaded: {grades.error.message}
        </p>
      </div>
    )
  }

  const commitLinked = grades.items
    .filter((record): record is GradeRecord & { readonly commitSha: string } => {
      return record.commitSha !== undefined
    })
    .sort((left, right) => right.gradedAt - left.gradedAt)

  const rows: readonly TableRow[] = commitLinked.map((record, index) => {
    const target = gradeTargetId(record)
    return {
      id: `${record.component}-${target}-${record.commitSha}-${record.gradedAt}-${index}`,
      cells: {
        work: (
          <div className={styles.workCell}>
            <span className={styles.mono}>{target}</span>
            <span className={styles.detail}>{formatComponentLabel(record.component)}</span>
          </div>
        ),
        commit: (
          <code className={styles.mono} title={record.commitSha}>
            {record.commitSha.slice(0, 7)}
          </code>
        ),
        outcome: (
          <Badge tone={record.outcome === 'passed' ? 'success' : 'danger'}>
            {record.outcome === 'passed' ? 'Passed' : 'Failed'}
          </Badge>
        ),
        gradedAt: <SyncTimestamp at={record.gradedAt} now={now} />,
      },
    }
  })

  return (
    <div className={styles.subsection}>
      <Heading level={3} size="sm">
        Recent commit-linked grades
      </Heading>
      {rows.length === 0 ? (
        <p className={styles.detail}>
          No commit-linked grades yet. Graded exercises, postmortems, and prevention commits will
          appear here after your repository syncs.
        </p>
      ) : (
        <Table
          caption="Recent commit-linked grades"
          columns={GRADE_COLUMNS}
          rows={rows}
          rowHeader="work"
        />
      )}
    </div>
  )
}

function CoworkerActivitySection({
  favors,
  now,
}: {
  readonly favors: SubFeedState<FavorRecord>
  readonly now: number
}) {
  if (favors.status === 'failed') {
    return (
      <div className={styles.subsection}>
        <Heading level={3} size="sm">
          Coworker PRs and scripted tickets
        </Heading>
        <p role="alert" className={styles.error}>
          Coworker PRs and tickets could not be loaded: {favors.error.message}
        </p>
      </div>
    )
  }

  const ordered = [...favors.items].sort((left, right) => right.recordedAt - left.recordedAt)
  const rows: readonly TableRow[] = ordered.map((favor) => {
    const badge = favorOutcomeBadge(favor.outcome)
    return {
      id: favor.id,
      cells: {
        coworker: <span className={styles.mono}>{favor.coworkerId}</span>,
        request: favor.ask,
        outcome: <Badge tone={badge.tone}>{badge.label}</Badge>,
        recordedAt: <SyncTimestamp at={favor.recordedAt} now={now} />,
      },
    }
  })

  return (
    <div className={styles.subsection}>
      <Heading level={3} size="sm">
        Coworker PRs and scripted tickets
      </Heading>
      <p className={styles.detail}>
        Incoming coworker requests and scripted customer tickets from your connected repository are
        tracked separately and never count as grades.
      </p>
      {rows.length === 0 ? (
        <p className={styles.detail}>
          No coworker PRs or scripted customer tickets recorded yet. Incoming coworker requests and
          tickets will appear here once opened.
        </p>
      ) : (
        <Table
          caption="Recent coworker PRs and scripted customer tickets"
          columns={FAVOR_COLUMNS}
          rows={rows}
          rowHeader="coworker"
        />
      )}
    </div>
  )
}

export type RepoSetupCardProps = {
  readonly readNow?: () => number
  readonly templateRepoUrl?: string
  readonly githubAppInstallUrl?: string
}

export function RepoSetupCard({
  readNow = defaultNow,
  templateRepoUrl,
  githubAppInstallUrl,
}: RepoSetupCardProps) {
  const api = useApi()
  const now = useClock(true, readNow)
  const { state, reload } = useRepoSetup(api)
  const badge = statusBadge(state)

  return (
    <Card as="section" aria-labelledby="account-repo">
      <div className={styles.section}>
        <div className={styles.header}>
          <Heading level={2} id="account-repo">
            GitHub starter repository
          </Heading>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>

        {state.status === 'loading' && (
          <p role="status" className={styles.paragraph}>
            Checking your repository connection…
          </p>
        )}

        {state.status === 'failed' && (
          <>
            <p role="alert" className={styles.error}>
              Your repository status could not be loaded: {state.error.message}
            </p>
            <div className={styles.actions}>
              <Button variant="secondary" onClick={reload}>
                Try again
              </Button>
            </div>
          </>
        )}

        {state.status === 'not_connected' && (
          <>
            <Walkthrough
              templateRepoUrl={templateRepoUrl}
              githubAppInstallUrl={githubAppInstallUrl}
            />
            <div className={styles.actions}>
              <Button variant="secondary" onClick={reload}>
                Refresh status
              </Button>
            </div>
          </>
        )}

        {state.status === 'connected' && (
          <>
            <dl className={styles.metaList}>
              <div className={styles.metaRow}>
                <dt>Repository</dt>
                <dd className={styles.mono}>{state.repo}</dd>
              </div>
              <div className={styles.metaRow}>
                <dt>Last timer sync</dt>
                <dd>
                  <SyncTimestamp at={state.lastSyncedAt} now={now} />
                </dd>
              </div>
            </dl>

            <div className={styles.actions}>
              <Button variant="secondary" size="small" disabled={state.refreshing} onClick={reload}>
                {state.refreshing ? 'Refreshing…' : 'Refresh status'}
              </Button>
            </div>

            <CommitGradesSection grades={state.grades} now={now} />
            <CoworkerActivitySection favors={state.favors} now={now} />

            <details className={styles.details}>
              <summary className={styles.detailsSummary}>Setup walkthrough</summary>
              <div className={styles.detailsBody}>
                <Walkthrough
                  templateRepoUrl={templateRepoUrl}
                  githubAppInstallUrl={githubAppInstallUrl}
                />
              </div>
            </details>
          </>
        )}

        <PermissionScope />
      </div>
    </Card>
  )
}
