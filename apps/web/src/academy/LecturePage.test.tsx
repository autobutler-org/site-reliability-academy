import { VideoManifestEntrySchema, type VideoManifestEntry } from '@sra/domain/contract'
import type { Course } from '@sra/domain/course'
import { parseActId, parseExerciseId, parseLectureId, parseModuleId } from '@sra/domain/ids'
import { parseWith } from '@sra/domain/parse'
import { err, ok, type Result } from '@sra/domain/result'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'

import { ApiProvider, createMemoryApiClient, type ApiClient, type MemoryExercise } from '../api'
import { AppStateProvider, type StorageLike } from '../state'
import { axeViolations } from '../test/axe'
import { ActsCourseMapPage } from './ActsCourseMap'
import { ExercisePage } from './ExercisePage'
import { LecturePage } from './LecturePage'

function must<T>(result: Result<T, unknown>): T {
  if (result.kind === 'err') throw new Error(`Bad fixture: ${JSON.stringify(result.error)}`)
  return result.value
}

const ACT_ID = must(parseActId('act-1'))
const MODULE_ID = must(parseModuleId('module-1-1'))
const LECTURE_ID = must(parseLectureId('lecture-1-1-1'))
const PRACTICE_ID = must(parseExerciseId('practice-1-1-1'))
const OUTAGE_ID = must(parseExerciseId('outage-1-1'))
const FINAL_ID = must(parseExerciseId('final-1'))

const QUIZ_QUESTIONS = [
  {
    id: 'q-slo-purpose',
    prompt: 'What does an SLO set a target over?',
    options: [
      { id: 'opt-sli', label: 'A user-facing service level indicator (SLI)' },
      { id: 'opt-cpu', label: 'Average server CPU temperature' },
    ],
    correctOptionId: 'opt-sli',
    explanation: 'SLOs set reliability targets over user-facing SLIs rather than raw hardware.',
  },
  {
    id: 'q-error-budget',
    prompt: 'How should a team respond when an error budget is nearly exhausted?',
    options: [
      { id: 'opt-freeze', label: 'Slow risky launches and invest in reliability work' },
      { id: 'opt-silence', label: 'Silence paging alerts until the month rolls over' },
    ],
    correctOptionId: 'opt-freeze',
    explanation:
      'Error budget policies trade release velocity for reliability when budget runs low.',
  },
] as const

const SAMPLE_COURSE: Course = {
  acts: [
    {
      id: ACT_ID,
      number: 1,
      title: 'Foundations',
      modules: [
        {
          id: MODULE_ID,
          number: 1,
          title: 'What SRE is and what an SLO is',
          runsIn: 'browser',
          lectures: [
            {
              id: LECTURE_ID,
              title: 'SLIs, SLOs, and error budgets',
              brief:
                '### The one thing\n\nMeasure what users feel, then leave room for change.\n\n### Hook\n\nAll servers were green while checkout timed out.',
              transcript: 'Let us walk through **SLIs and error budgets** together.',
              quiz: QUIZ_QUESTIONS,
              exercise: {
                pressure: 'practice',
                id: PRACTICE_ID,
                title: 'Define an SLO for checkout',
              },
            },
          ],
          outage: {
            pressure: 'module_final',
            id: OUTAGE_ID,
            title: 'Module 1.1 outage',
            summary: 'A pod that will not start',
          },
        },
      ],
      final: {
        pressure: 'act_final',
        id: FINAL_ID,
        title: 'Act I final',
      },
    },
  ],
}

const SAMPLE_EXERCISES: readonly MemoryExercise[] = [
  {
    id: PRACTICE_ID,
    policy: { pressure: 'practice' },
    variants: ['variant-a', 'variant-b'],
    actId: ACT_ID,
  },
  {
    id: OUTAGE_ID,
    policy: { pressure: 'module_final' },
    variants: ['variant-a', 'variant-b'],
    actId: ACT_ID,
  },
]

const VIDEO_MANIFEST_ENTRY: VideoManifestEntry = must(
  parseWith(VideoManifestEntrySchema)({
    kind: 'video',
    lectureId: LECTURE_ID,
    durationMs: 480_000,
    chapters: [
      { title: 'The one thing', startMs: 0 },
      { title: 'The checkout hook', startMs: 90_000 },
    ],
    captionsUrl: 'https://video.example.test/lecture-1-1-1/captions.vtt',
    transcriptUrl: 'https://video.example.test/lecture-1-1-1/transcript.md',
  })
)

function memoryStorage(initial: Readonly<Record<string, string>> = {}): StorageLike & {
  readonly data: Map<string, string>
} {
  const data = new Map<string, string>(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function renderLectureApp({
  api,
  initialEntry = `/lecture/${LECTURE_ID}`,
  outline = ok(SAMPLE_COURSE),
  storage = memoryStorage(),
  now = () => 1_700_000_000_000,
}: {
  readonly api: ApiClient
  readonly initialEntry?: string
  readonly outline?: Result<
    Course,
    readonly { readonly file: string; readonly field: string; readonly message: string }[]
  >
  readonly storage?: StorageLike
  readonly now?: () => number
}) {
  return render(
    <ApiProvider client={api}>
      <AppStateProvider storage={storage}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/acts" element={<ActsCourseMapPage outline={outline} />} />
            <Route
              path="/lecture/:lectureId"
              element={<LecturePage outline={outline} now={now} />}
            />
            <Route
              path="/exercise/:exerciseId"
              element={<ExercisePage outline={outline} now={now} />}
            />
          </Routes>
        </MemoryRouter>
      </AppStateProvider>
    </ApiProvider>
  )
}

describe('LecturePage', () => {
  it('navigates from ActsCourseMap to LecturePage (brief fallback), grades and retries the quiz via createMemoryApiClient, and navigates straight to the paired practice exercise', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage({
      'sra:progress:v1': '{"version":1,"lessons":{}}',
      'feauxbernetes:v1': '{"version":1}',
    })
    const api = createMemoryApiClient({
      exercises: SAMPLE_EXERCISES,
      videos: [{ kind: 'brief', lectureId: LECTURE_ID }],
      quizzes: [{ lectureId: LECTURE_ID, questions: QUIZ_QUESTIONS }],
    })

    renderLectureApp({ api, initialEntry: '/acts', storage })

    await user.click(screen.getByRole('link', { name: 'SLIs, SLOs, and error budgets' }))

    expect(
      screen.getByRole('heading', { level: 1, name: 'SLIs, SLOs, and error budgets' })
    ).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('Written brief')).toBeInTheDocument()
    })
    expect(screen.getByText(/Measure what users feel/)).toBeInTheDocument()

    const submitButton = screen.getByRole('button', { name: 'Check answers' })
    expect(submitButton).toBeDisabled()

    await user.click(screen.getByLabelText('A user-facing service level indicator (SLI)'))
    await user.click(screen.getByLabelText('Silence paging alerts until the month rolls over'))
    expect(submitButton).toBeEnabled()

    await user.click(submitButton)

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /You answered 1 of 2 questions correctly/
      )
    })
    expect(screen.getByText('Correct')).toBeInTheDocument()
    expect(screen.getByText('Not quite')).toBeInTheDocument()
    expect(
      screen.getByText(/SLOs set reliability targets over user-facing SLIs/)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Error budget policies trade release velocity for reliability/)
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    const secondOption = screen.getByLabelText('Slow risky launches and invest in reliability work')
    secondOption.focus()
    await user.keyboard(' ')
    await user.click(screen.getByRole('button', { name: 'Check answers again' }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /You answered 2 of 2 questions correctly/
      )
    })
    expect(screen.getByText('Quiz passed')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    const records = must(await api.listGradeRecords()).grades
    expect(records.map((record) => [record.component, record.outcome])).toEqual([
      ['lecture_quiz', 'failed'],
      ['lecture_quiz', 'passed'],
    ])
    expect(must(await api.getMe()).grades).toEqual([])
    expect(storage.data.get('sra:progress:v1')).toBe('{"version":1,"lessons":{}}')
    expect(storage.data.get('feauxbernetes:v1')).toBe('{"version":1}')

    await user.click(
      screen.getByRole('link', { name: /Start practice: Define an SLO for checkout/ })
    )
    expect(
      screen.getByRole('heading', { level: 1, name: 'Define an SLO for checkout' })
    ).toBeInTheDocument()
  })

  it('renders the signed video player when a manifest video exists and falls back to the written brief when removed', async () => {
    const storage = memoryStorage()
    const videoApi = createMemoryApiClient({
      exercises: SAMPLE_EXERCISES,
      videos: [VIDEO_MANIFEST_ENTRY],
      quizzes: [{ lectureId: LECTURE_ID, questions: QUIZ_QUESTIONS }],
    })

    const { unmount } = renderLectureApp({ api: videoApi, storage })

    const video = await screen.findByLabelText<HTMLVideoElement>(
      'Video: SLIs, SLOs, and error budgets'
    )
    expect(video).toHaveAttribute('src', expect.stringContaining('playlist.m3u8?expires='))

    const chapters = within(screen.getByRole('navigation', { name: 'Video chapters' }))
    fireEvent.click(chapters.getByRole('button', { name: /The checkout hook/ }))
    expect(video.currentTime).toBe(90)
    expect(await axeViolations()).toEqual([])

    unmount()

    const briefOnlyApi = createMemoryApiClient({
      exercises: SAMPLE_EXERCISES,
      videos: [],
      quizzes: [{ lectureId: LECTURE_ID, questions: QUIZ_QUESTIONS }],
    })
    renderLectureApp({ api: briefOnlyApi, storage })

    await waitFor(() => {
      expect(screen.getByText('Written brief')).toBeInTheDocument()
    })
    expect(screen.queryByLabelText('Video: SLIs, SLOs, and error budgets')).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('handles quiz submission errors and lets the learner clear answers', async () => {
    const user = userEvent.setup()
    const baseApi = createMemoryApiClient({
      exercises: SAMPLE_EXERCISES,
      videos: [{ kind: 'brief', lectureId: LECTURE_ID }],
      quizzes: [{ lectureId: LECTURE_ID, questions: QUIZ_QUESTIONS }],
    })
    const failingApi: ApiClient = {
      ...baseApi,
      submitLectureQuiz: async () =>
        err({ code: 'server_error', message: 'Quiz service temporarily unavailable' }),
    }

    renderLectureApp({ api: failingApi })

    await user.click(screen.getByLabelText('A user-facing service level indicator (SLI)'))
    await user.click(screen.getByLabelText('Slow risky launches and invest in reliability work'))
    await user.click(screen.getByRole('button', { name: 'Check answers' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Quiz service temporarily unavailable')
    })
    expect(await axeViolations()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear answers' }))
    expect(screen.getByRole('button', { name: 'Check answers' })).toBeDisabled()
  })

  it('renders a not-found state for an unknown lecture and an alert when the outline fails to load', async () => {
    const api = createMemoryApiClient()
    const { unmount } = renderLectureApp({ api, initialEntry: '/lecture/does-not-exist' })

    expect(screen.getByRole('heading', { level: 1, name: 'Lecture not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'course map' })).toHaveAttribute('href', '/acts')
    expect(await axeViolations()).toEqual([])

    unmount()

    renderLectureApp({
      api,
      outline: err([
        {
          file: 'packages/content/outline/act-1.json',
          field: 'modules.0.lectures.0.title',
          message: 'must not be blank',
        },
      ]),
    })

    const alert = screen.getByRole('alert')
    expect(
      within(alert).getByRole('heading', { level: 2, name: 'Could not load the course outline' })
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })
})
