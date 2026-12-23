import type { FormEvent } from 'react'
import { useParams } from 'react-router'

import { loadOutline } from '@sra/content/outline'
import { formatFileError, type ContentFileError } from '@sra/content/parse'
import type { ApiError, VideoManifestEntry } from '@sra/domain/contract'
import type { Act, Course, Lecture, Module } from '@sra/domain/course'
import { pipe } from '@sra/domain/fn'
import { parseLectureId, type LectureId } from '@sra/domain/ids'
import { match, type Result } from '@sra/domain/result'

import {
  getLectureState,
  selectLecturePlaybackExpired,
  selectLectureQuizAnswer,
  selectLectureQuizQuestionResult,
  selectVideoManifestEntry,
  useAppDispatch,
  useAppState,
  type LectureState,
  type VideoManifestState,
} from '../state'
import { Badge, Button, Card, Heading } from '../ui'
import { RUNS_IN_META } from './exerciseModel'
import styles from './LecturePage.module.css'
import { exerciseHref } from './links'
import { RouteLink } from './RouteLink'
import { useClock } from './useClock'
import { useLectureVideo } from './useLectureVideo'
import { VideoPlayer } from './VideoPlayer'

const DEFAULT_OUTLINE: Result<Course, readonly ContentFileError[]> = loadOutline()

export type LectureEntry = {
  readonly lecture: Lecture
  readonly act: Act
  readonly module: Module
}

export type LectureViewProps = {
  readonly entry: LectureEntry
  readonly lectureState: LectureState
  readonly manifestStatus: VideoManifestState['status']
  readonly manifestEntry: VideoManifestEntry | null
  readonly manifestError?: ApiError | null
  readonly isExpired: boolean
  readonly onRequestPlayback: () => void
  readonly onRetryManifest: () => void
  readonly onVideoPositionChange: (seconds: number) => void
  readonly onVideoEnded: () => void
  readonly onSelectQuizAnswer: (questionId: string, optionId: string) => void
  readonly onSubmitQuiz: () => void
  readonly onResetQuiz: () => void
  readonly onDismissQuizError: () => void
}

export type LecturePageProps = {
  readonly outline?: Result<Course, readonly ContentFileError[]>
  readonly now?: () => number
}

function findLectureInCourse(course: Course, lectureId: LectureId): LectureEntry | null {
  for (const act of course.acts) {
    for (const module of act.modules) {
      for (const lecture of module.lectures) {
        if (lecture.id === lectureId) {
          return { lecture, act, module }
        }
      }
    }
  }
  return null
}

export function LectureView({
  entry,
  lectureState,
  manifestStatus,
  manifestEntry,
  manifestError,
  isExpired,
  onRequestPlayback,
  onRetryManifest,
  onVideoPositionChange,
  onVideoEnded,
  onSelectQuizAnswer,
  onSubmitQuiz,
  onResetQuiz,
  onDismissQuizError,
}: LectureViewProps) {
  const { lecture, act, module } = entry
  const runsIn = RUNS_IN_META[module.runsIn]
  const questions = lecture.quiz ?? []
  const { quiz } = lectureState
  const submitting = quiz.phase.status === 'submitting'
  const gradedResult =
    quiz.phase.status === 'graded'
      ? quiz.phase.result
      : quiz.phase.status === 'submitting'
        ? quiz.phase.lastResult
        : null
  const allAnswered =
    questions.length > 0 &&
    questions.every((question) => selectLectureQuizAnswer(quiz, question.id) !== undefined)

  const handleQuizSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!allAnswered || submitting) return
    onSubmitQuiz()
  }

  return (
    <article className={styles.page}>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <RouteLink to="/acts">Course map</RouteLink>
        <span aria-hidden="true" className={styles.breadcrumbSeparator}>
          /
        </span>
        <span>
          Act {act.number}: {act.title}
        </span>
        <span aria-hidden="true" className={styles.breadcrumbSeparator}>
          /
        </span>
        <span>
          Module {module.number}: {module.title}
        </span>
      </nav>

      <header className={styles.header}>
        <Heading level={1}>{lecture.title}</Heading>
        <div className={styles.badges}>
          <Badge tone="accent">Lecture</Badge>
          <Badge>{runsIn.label}</Badge>
          {gradedResult?.outcome === 'passed' && <Badge tone="success">Quiz passed</Badge>}
        </div>
      </header>

      <Card as="section" aria-labelledby="lecture-media-title">
        <div className={styles.sectionBody}>
          <Heading level={2} id="lecture-media-title">
            Watch or read
          </Heading>
          <VideoPlayer
            title={lecture.title}
            brief={lecture.brief}
            transcript={lecture.transcript}
            manifestStatus={manifestStatus}
            manifestEntry={manifestEntry}
            manifestError={manifestError}
            playback={lectureState.playback}
            positionSeconds={lectureState.positionSeconds}
            isExpired={isExpired}
            onRequestPlayback={onRequestPlayback}
            onRetryManifest={onRetryManifest}
            onPositionChange={onVideoPositionChange}
            onEnded={onVideoEnded}
          />
        </div>
      </Card>

      {questions.length > 0 && (
        <Card as="section" aria-labelledby="lecture-quiz-title">
          <div className={styles.sectionBody}>
            <Heading level={2} id="lecture-quiz-title">
              Comprehension check
            </Heading>
            <p className={styles.sectionLede}>
              Check your understanding before moving into the practice exercise. Unlimited retries
              are allowed.
            </p>

            {quiz.error && (
              <Card role="alert">
                <div className={styles.alertBody}>
                  <p className={styles.alertText}>{quiz.error.message}</p>
                  <Button variant="secondary" size="small" onClick={onDismissQuizError}>
                    Dismiss
                  </Button>
                </div>
              </Card>
            )}

            <form className={styles.quizForm} onSubmit={handleQuizSubmit}>
              {questions.map((question, index) => {
                const selected = selectLectureQuizAnswer(quiz, question.id)
                const questionResult = selectLectureQuizQuestionResult(quiz, question.id)

                return (
                  <fieldset key={question.id} className={styles.question}>
                    <legend className={styles.questionPrompt}>
                      {index + 1}. {question.prompt}
                    </legend>
                    <div className={styles.options}>
                      {question.options.map((option) => (
                        <label key={option.id} className={styles.option}>
                          <input
                            type="radio"
                            name={question.id}
                            value={option.id}
                            checked={selected === option.id}
                            disabled={submitting}
                            onChange={() => onSelectQuizAnswer(question.id, option.id)}
                          />
                          <span>{option.label}</span>
                        </label>
                      ))}
                    </div>
                    {questionResult && (
                      <div className={styles.feedback}>
                        <Badge tone={questionResult.correct ? 'success' : 'danger'}>
                          {questionResult.correct ? 'Correct' : 'Not quite'}
                        </Badge>
                        <p className={styles.explanation}>{questionResult.explanation}</p>
                      </div>
                    )}
                  </fieldset>
                )
              })}

              <div className={styles.actions}>
                <Button type="submit" disabled={submitting || !allAnswered}>
                  {submitting
                    ? 'Checking answers…'
                    : gradedResult
                      ? 'Check answers again'
                      : 'Check answers'}
                </Button>
                {(quiz.answers.length > 0 || gradedResult !== null) && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={submitting}
                    onClick={onResetQuiz}
                  >
                    Clear answers
                  </Button>
                )}
              </div>
            </form>

            <div role="status" aria-live="polite" className={styles.quizStatus}>
              {gradedResult && (
                <>
                  <Badge tone={gradedResult.outcome === 'passed' ? 'success' : 'danger'}>
                    {gradedResult.outcome === 'passed' ? 'Passed' : 'Try again'}
                  </Badge>
                  <p className={styles.statusMessage}>
                    You answered {gradedResult.correctCount} of {gradedResult.totalCount}{' '}
                    {gradedResult.totalCount === 1 ? 'question' : 'questions'} correctly.{' '}
                    {gradedResult.outcome === 'passed'
                      ? 'You are ready for the paired practice exercise.'
                      : 'Review the explanations above and retry as many times as you like.'}
                  </p>
                </>
              )}
            </div>
          </div>
        </Card>
      )}

      <Card as="section" aria-labelledby="lecture-practice-title">
        <div className={styles.sectionBody}>
          <Heading level={2} id="lecture-practice-title">
            Paired practice exercise
          </Heading>
          <p className={styles.sectionLede}>
            Put this lecture to work in {lecture.exercise.title}. Practice exercises are untimed and
            can be restarted or paused at any time.
          </p>
          <div className={styles.actions}>
            <RouteLink appearance="primary" to={exerciseHref(lecture.exercise.id)}>
              Start practice: {lecture.exercise.title}
            </RouteLink>
            <RouteLink appearance="secondary" to="/acts">
              Back to course map
            </RouteLink>
          </div>
        </div>
      </Card>
    </article>
  )
}

function LectureNotFound() {
  return (
    <article className={styles.page}>
      <Heading level={1}>Lecture not found</Heading>
      <Card role="note">
        <p className={styles.notice}>
          That lecture does not exist in the course outline. Return to the{' '}
          <RouteLink to="/acts">course map</RouteLink> to choose a lecture.
        </p>
      </Card>
    </article>
  )
}

function ConnectedLecture({
  entry,
  now,
}: {
  readonly entry: LectureEntry
  readonly now?: () => number
}) {
  const state = useAppState()
  const dispatch = useAppDispatch()
  const lectureId = entry.lecture.id
  const lectureState = getLectureState(state, lectureId)
  const manifestEntry = selectVideoManifestEntry(state, lectureId)
  const clockActive = lectureState.playback.status === 'ready'
  const clockNow = useClock(clockActive, now)
  const currentNow = now ? now() : clockNow
  const isExpired = selectLecturePlaybackExpired(lectureState.playback, currentNow)

  useLectureVideo({
    lectureId,
    manifestStatus: state.videoManifest.status,
    manifestEntry,
    playback: lectureState.playback,
    isExpired,
    dispatch,
  })

  return (
    <LectureView
      entry={entry}
      lectureState={lectureState}
      manifestStatus={state.videoManifest.status}
      manifestEntry={manifestEntry}
      manifestError={state.videoManifest.status === 'error' ? state.videoManifest.error : null}
      isExpired={isExpired}
      onRequestPlayback={() => dispatch({ type: 'lecture_playback_requested', lectureId })}
      onRetryManifest={() => dispatch({ type: 'video_manifest_requested' })}
      onVideoPositionChange={(positionSeconds) =>
        dispatch({ type: 'lecture_video_position_changed', lectureId, positionSeconds })
      }
      onVideoEnded={() =>
        dispatch({ type: 'lecture_video_position_changed', lectureId, positionSeconds: 0 })
      }
      onSelectQuizAnswer={(questionId, optionId) =>
        dispatch({ type: 'lecture_quiz_answer_selected', lectureId, questionId, optionId })
      }
      onSubmitQuiz={() => dispatch({ type: 'lecture_quiz_submit_requested', lectureId })}
      onResetQuiz={() => dispatch({ type: 'lecture_quiz_reset', lectureId })}
      onDismissQuizError={() => dispatch({ type: 'lecture_quiz_error_dismissed', lectureId })}
    />
  )
}

export function LecturePage({ outline = DEFAULT_OUTLINE, now }: LecturePageProps = {}) {
  const { lectureId: rawId } = useParams<{ lectureId: string }>()

  return pipe(
    outline,
    match({
      err: (errors) => (
        <article className={styles.page}>
          <Heading level={1}>Lecture</Heading>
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
      ok: (course) => {
        if (!rawId) return <LectureNotFound />
        const parsed = parseLectureId(rawId)
        if (parsed.kind === 'err') return <LectureNotFound />
        const entry = findLectureInCourse(course, parsed.value)
        if (!entry) return <LectureNotFound />
        return <ConnectedLecture entry={entry} now={now} />
      },
    })
  )
}
