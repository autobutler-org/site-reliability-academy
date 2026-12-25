import { loadOutline } from '@sra/content/outline'
import type { Act, Course, Grade, Module, RunsIn } from '@sra/domain/course'
import {
  parseActId,
  parseExerciseId,
  parseLectureId,
  parseModuleId,
  type ActId,
  type ExerciseId,
  type LectureId,
  type ModuleId,
} from '@sra/domain/ids'
import { err, isOk, ok, type Result } from '@sra/domain/result'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'

import { ApiProvider, createMemoryApiClient } from '../api'
import { AppStateProvider } from '../state'
import { axeViolations } from '../test/axe'
import { ActsCourseMap, ActsCourseMapPage } from './ActsCourseMap'
import { ExercisePage } from './ExercisePage'
import { LecturePage } from './LecturePage'

function must<T>(result: Result<T, unknown>): T {
  if (!isOk(result)) {
    throw new Error('Unexpected parse failure in test fixture')
  }
  return result.value
}

const actId = (raw: string): ActId => must(parseActId(raw))
const moduleId = (raw: string): ModuleId => must(parseModuleId(raw))
const lectureId = (raw: string): LectureId => must(parseLectureId(raw))
const exerciseId = (raw: string): ExerciseId => must(parseExerciseId(raw))

function makeModule(
  id: string,
  number: number,
  title: string,
  runsIn: RunsIn,
  lectureCount = 0
): Module {
  return {
    id: moduleId(`module-${id}`),
    number,
    title,
    runsIn,
    lectures: Array.from({ length: lectureCount }, (_, index) => ({
      id: lectureId(`lecture-${id}-${index + 1}`),
      title: `Lecture ${index + 1}`,
      exercise: {
        pressure: 'practice' as const,
        id: exerciseId(`practice-${id}-${index + 1}`),
        title: `Practice ${index + 1}`,
      },
    })),
    outage: {
      pressure: 'module_final',
      id: exerciseId(`outage-${id}`),
      title: `Outage ${id}`,
      summary: `Summary for outage ${id}`,
    },
  }
}

const CUSTOM_MODULE_1 = makeModule('a1', 1, 'Alpha setup', 'browser', 1)
const CUSTOM_MODULE_2 = makeModule('a2', 2, 'Beta hybrid', 'both', 2)
const CUSTOM_MODULE_3 = makeModule('b1', 1, 'Gamma cluster', 'cluster')

const CUSTOM_ACT_1: Act = {
  id: actId('custom-act-1'),
  number: 1,
  title: 'First custom act',
  modules: [CUSTOM_MODULE_1, CUSTOM_MODULE_2],
  final: {
    pressure: 'act_final',
    id: exerciseId('custom-final-1'),
    title: 'First custom final',
  },
}

const CUSTOM_ACT_2: Act = {
  id: actId('custom-act-2'),
  number: 2,
  title: 'Second custom act',
  modules: [CUSTOM_MODULE_3],
  final: {
    pressure: 'act_final',
    id: exerciseId('custom-final-2'),
    title: 'Second custom final',
  },
}

const EMPTY_ACT: Act = {
  id: actId('custom-act-3'),
  number: 3,
  title: 'Empty custom act',
  modules: [],
  final: {
    pressure: 'act_final',
    id: exerciseId('custom-final-3'),
    title: 'Empty act final',
  },
}

const CUSTOM_COURSE: Course = {
  acts: [CUSTOM_ACT_1, CUSTOM_ACT_2, EMPTY_ACT],
}

const RUNS_IN_TEXT: Readonly<Record<RunsIn, string>> = {
  browser: 'Browser',
  cluster: 'Cluster',
  both: 'Browser and cluster',
}

function moduleCard(module: Module): HTMLElement {
  const heading = screen.getByRole('heading', {
    level: 3,
    name: `Module ${module.number} ${module.title}`,
  })
  const card = heading.closest('li')
  if (!card) {
    throw new Error(`Expected module card list item for ${module.id}`)
  }
  return card
}

function renderInRouter(ui: ReactElement, signInUrl?: string) {
  const api = createMemoryApiClient()
  const wrap = (page: ReactElement) => (
    <ApiProvider client={api} signInUrl={signInUrl}>
      <AppStateProvider>
        <MemoryRouter>{page}</MemoryRouter>
      </AppStateProvider>
    </ApiProvider>
  )
  const result = render(wrap(ui))
  return { ...result, rerender: (next: ReactElement) => result.rerender(wrap(next)) }
}

describe('ActsCourseMapPage', () => {
  it('renders the full outline from loadOutline() as a signed-out preview', async () => {
    const outline = loadOutline()
    expect(isOk(outline)).toBe(true)
    if (!isOk(outline)) return

    renderInRouter(<ActsCourseMapPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Course map' })).toBeInTheDocument()

    const preview = screen.getByRole('note')
    expect(within(preview).getByText('Preview')).toBeInTheDocument()
    expect(preview).toHaveTextContent(/appear here once your first exercise is graded/)
    expect(preview).not.toHaveTextContent(/sign/i)

    for (const act of outline.value.acts) {
      const section = screen.getByRole('region', { name: `Act ${act.number}: ${act.title}` })
      expect(section).toBeInTheDocument()
      expect(
        within(section).getByRole('heading', { level: 3, name: act.final.title })
      ).toBeInTheDocument()
      expect(within(section).getByRole('link', { name: act.final.title })).toHaveAttribute(
        'href',
        `/exercise/${act.final.id}`
      )

      for (const module of act.modules) {
        const card = within(section)
          .getByRole('heading', { level: 3, name: `Module ${module.number} ${module.title}` })
          .closest('li')
        expect(card).not.toBeNull()
        expect(within(card!).getByText(RUNS_IN_TEXT[module.runsIn])).toBeInTheDocument()
        expect(within(card!).getByRole('link', { name: module.outage.title })).toHaveAttribute(
          'href',
          `/exercise/${module.outage.id}`
        )
        expect(within(card!).queryByText('Locked')).not.toBeInTheDocument()
        expect(within(card!).queryByText('Unlocked')).not.toBeInTheDocument()
        expect(within(card!).queryByText('Passed')).not.toBeInTheDocument()
      }
    }

    expect(await axeViolations()).toEqual([])
  }, 15_000)

  it('renders an alert when the outline fails to load', async () => {
    renderInRouter(
      <ActsCourseMapPage
        outline={err([
          {
            file: 'packages/content/outline/act-1.json',
            field: 'modules.0.title',
            message: 'must not be blank',
          },
        ])}
      />
    )

    const alert = screen.getByRole('alert')
    expect(
      within(alert).getByRole('heading', { level: 2, name: 'Could not load the course outline' })
    ).toBeInTheDocument()
    expect(
      within(alert).getByText(
        'packages/content/outline/act-1.json: modules.0.title: must not be blank'
      )
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })
})

describe('ActsCourseMap', () => {
  it('tells a visitor to sign in only when the site has an API to sign in to', () => {
    renderInRouter(
      <ActsCourseMap course={CUSTOM_COURSE} learner={{ status: 'signed_out' }} />,
      'https://api.example.test/auth/github'
    )

    expect(screen.getByRole('note')).toHaveTextContent(
      'No learner is signed in. You are viewing the full course map as a preview; sign in to track grades and unlock modules.'
    )
  })

  it('renders entirely from its course prop in signed-out preview mode', async () => {
    renderInRouter(<ActsCourseMap course={CUSTOM_COURSE} learner={{ status: 'signed_out' }} />)

    expect(screen.getByText(/3 acts, 3 modules/)).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(/preview/i)

    const first = moduleCard(CUSTOM_MODULE_1)
    expect(within(first).getByText('Browser')).toBeInTheDocument()
    expect(within(first).getByText('1 lecture')).toBeInTheDocument()
    expect(within(first).getByRole('link', { name: 'Lecture 1' })).toHaveAttribute(
      'href',
      '/lecture/lecture-a1-1'
    )
    expect(within(first).getByRole('link', { name: 'Practice 1' })).toHaveAttribute(
      'href',
      '/exercise/practice-a1-1'
    )
    expect(within(first).getByRole('link', { name: 'Outage a1' })).toHaveAttribute(
      'href',
      '/exercise/outage-a1'
    )
    expect(within(first).getByText(/Summary for outage a1/)).toBeInTheDocument()

    const second = moduleCard(CUSTOM_MODULE_2)
    expect(within(second).getByText('Browser and cluster')).toBeInTheDocument()
    expect(within(second).getByText('2 lectures')).toBeInTheDocument()
    expect(within(second).getByRole('link', { name: 'Lecture 2' })).toHaveAttribute(
      'href',
      '/lecture/lecture-a2-2'
    )
    expect(within(second).getByRole('link', { name: 'Practice 2' })).toHaveAttribute(
      'href',
      '/exercise/practice-a2-2'
    )

    const third = moduleCard(CUSTOM_MODULE_3)
    expect(within(third).getByText('Cluster')).toBeInTheDocument()

    const emptySection = screen.getByRole('region', { name: 'Act 3: Empty custom act' })
    expect(within(emptySection).getByText('No modules in this act yet.')).toBeInTheDocument()
    expect(within(emptySection).getByText('0 modules')).toBeInTheDocument()

    expect(await axeViolations()).toEqual([])
  })

  it('shows only the first module unlocked for a signed-in learner with no grades', async () => {
    renderInRouter(
      <ActsCourseMap course={CUSTOM_COURSE} learner={{ status: 'signed_in', grades: [] }} />
    )

    expect(screen.queryByRole('note')).not.toBeInTheDocument()

    expect(within(moduleCard(CUSTOM_MODULE_1)).getByText('Unlocked')).toBeInTheDocument()
    expect(within(moduleCard(CUSTOM_MODULE_2)).getByText('Locked')).toBeInTheDocument()
    expect(within(moduleCard(CUSTOM_MODULE_3)).getByText('Locked')).toBeInTheDocument()

    const act1Section = screen.getByRole('region', { name: 'Act 1: First custom act' })
    expect(within(act1Section).getByText('0 of 2 modules passed')).toBeInTheDocument()
    expect(within(act1Section).getByText('Not attempted')).toBeInTheDocument()

    expect(await axeViolations()).toEqual([])
  })

  it('shows passed, unlocked, failed retry, and act-final gating from learner grades', async () => {
    const grades: readonly Grade[] = [
      { exerciseId: CUSTOM_MODULE_1.outage.id, outcome: 'passed' },
      { exerciseId: CUSTOM_MODULE_2.outage.id, outcome: 'failed' },
      { exerciseId: CUSTOM_ACT_1.final.id, outcome: 'failed' },
    ]

    renderInRouter(
      <ActsCourseMap course={CUSTOM_COURSE} learner={{ status: 'signed_in', grades }} />
    )

    expect(within(moduleCard(CUSTOM_MODULE_1)).getByText('Passed')).toBeInTheDocument()

    const second = moduleCard(CUSTOM_MODULE_2)
    expect(within(second).getByText('Unlocked')).toBeInTheDocument()
    expect(within(second).getByText(/Next attempt uses a new variant/)).toBeInTheDocument()

    expect(within(moduleCard(CUSTOM_MODULE_3)).getByText('Locked')).toBeInTheDocument()

    const act1Section = screen.getByRole('region', { name: 'Act 1: First custom act' })
    expect(within(act1Section).getByText('1 of 2 modules passed')).toBeInTheDocument()
    expect(within(act1Section).getByText('Failed')).toBeInTheDocument()

    expect(await axeViolations()).toEqual([])
  })

  it('unlocks the next act only after the act final is passed', async () => {
    const outagesOnly: readonly Grade[] = [
      { exerciseId: CUSTOM_MODULE_1.outage.id, outcome: 'passed' },
      { exerciseId: CUSTOM_MODULE_2.outage.id, outcome: 'passed' },
    ]

    const { rerender } = renderInRouter(
      <ActsCourseMap
        course={CUSTOM_COURSE}
        learner={{ status: 'signed_in', grades: outagesOnly }}
      />
    )

    expect(within(moduleCard(CUSTOM_MODULE_1)).getByText('Passed')).toBeInTheDocument()
    expect(within(moduleCard(CUSTOM_MODULE_2)).getByText('Passed')).toBeInTheDocument()
    expect(within(moduleCard(CUSTOM_MODULE_3)).getByText('Locked')).toBeInTheDocument()

    const withFinal: readonly Grade[] = [
      ...outagesOnly,
      { exerciseId: CUSTOM_ACT_1.final.id, outcome: 'passed' },
    ]

    rerender(
      <ActsCourseMap course={CUSTOM_COURSE} learner={{ status: 'signed_in', grades: withFinal }} />
    )

    const act1Section = screen.getByRole('region', { name: 'Act 1: First custom act' })
    expect(within(act1Section).getByText('2 of 2 modules passed')).toBeInTheDocument()
    expect(
      within(
        within(act1Section)
          .getByRole('heading', { level: 3, name: CUSTOM_ACT_1.final.title })
          .closest('div')!
      ).getByText('Passed')
    ).toBeInTheDocument()
    expect(within(moduleCard(CUSTOM_MODULE_3)).getByText('Unlocked')).toBeInTheDocument()

    expect(await axeViolations()).toEqual([])
  })
})

describe('ActsCourseMapPage with the in-memory ApiClient', () => {
  it('reflects passed, unlocked, locked, and failed-retry states from grades returned by createMemoryApiClient', async () => {
    const outline = must(loadOutline())
    const act1 = outline.acts[0]
    const first = act1?.modules[0]
    const second = act1?.modules[1]
    const third = act1?.modules[2]
    if (!act1 || !first || !second || !third) {
      throw new Error('Expected at least 3 modules in Act 1 of the outline')
    }

    const act1Outline = ok({ acts: [act1] })
    const passingApi = createMemoryApiClient()
    const initialMe = must(await passingApi.getMe())

    const { rerender } = renderInRouter(
      <ActsCourseMapPage
        outline={act1Outline}
        learner={{ status: 'signed_in', grades: initialMe.grades }}
      />
    )

    expect(within(moduleCard(first)).getByText('Unlocked')).toBeInTheDocument()
    expect(within(moduleCard(second)).getByText('Locked')).toBeInTheDocument()

    const started = must(await passingApi.startAttempt(first.outage.id))
    must(await passingApi.submitAttempt(started.id, { note: 'Fixed the outage' }))
    const updatedMe = must(await passingApi.getMe())

    rerender(
      <ActsCourseMapPage
        outline={act1Outline}
        learner={{ status: 'signed_in', grades: updatedMe.grades }}
      />
    )

    expect(within(moduleCard(first)).getByText('Passed')).toBeInTheDocument()
    expect(within(moduleCard(second)).getByText('Unlocked')).toBeInTheDocument()
    expect(within(moduleCard(third)).getByText('Locked')).toBeInTheDocument()

    const act1Section = screen.getByRole('region', { name: `Act ${act1.number}: ${act1.title}` })
    expect(
      within(act1Section).getByText(`1 of ${act1.modules.length} modules passed`)
    ).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    const failingApi = createMemoryApiClient({ gradeAttempt: () => 'failed' })
    const failedStart = must(await failingApi.startAttempt(first.outage.id))
    must(await failingApi.submitAttempt(failedStart.id, { note: 'Still broken' }))
    const failedMe = must(await failingApi.getMe())

    rerender(
      <ActsCourseMapPage
        outline={act1Outline}
        learner={{ status: 'signed_in', grades: failedMe.grades }}
      />
    )

    expect(within(moduleCard(first)).getByText('Unlocked')).toBeInTheDocument()
    expect(
      within(moduleCard(first)).getByText(/Next attempt uses a new variant/)
    ).toBeInTheDocument()
    expect(within(moduleCard(second)).getByText('Locked')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('navigates from the course map into an exercise and runs start, restart, and submit against the in-memory ApiClient', async () => {
    const user = userEvent.setup()
    const outline = must(loadOutline())
    const firstOutage = outline.acts[0]?.modules[0]?.outage
    if (!firstOutage) throw new Error('Expected first outage in outline')

    let currentTime = 1_700_000_000_000
    const api = createMemoryApiClient({
      now: () => {
        currentTime += 1_000
        return currentTime
      },
    })

    render(
      <ApiProvider client={api}>
        <AppStateProvider>
          <MemoryRouter initialEntries={['/acts']}>
            <Routes>
              <Route path="/acts" element={<ActsCourseMapPage />} />
              <Route
                path="/exercise/:exerciseId"
                element={<ExercisePage now={() => currentTime} />}
              />
            </Routes>
          </MemoryRouter>
        </AppStateProvider>
      </ApiProvider>
    )

    await user.click(screen.getByRole('link', { name: firstOutage.title }))
    expect(screen.getByRole('heading', { level: 1, name: firstOutage.title })).toBeInTheDocument()

    const notes = screen.getByRole('textbox', { name: 'Investigation notes' })
    await user.type(notes, 'Diagnosed broken readiness probe')

    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Submit attempt' })).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm restart' })
    )
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Attempt history' })).toBeInTheDocument()
    })
    expect(notes).toHaveValue('Diagnosed broken readiness probe')

    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeInTheDocument()
    })

    const me = must(await api.getMe())
    expect(me.grades).toEqual([{ exerciseId: firstOutage.id, outcome: 'passed' }])
  })

  it('plays Module 1.1 straight through: lecture brief and quiz, practice, the outage with a restart, and Module 1.2 unlocks', async () => {
    const user = userEvent.setup()
    const outline = must(loadOutline())
    const first = outline.acts[0]?.modules[0]
    const second = outline.acts[0]?.modules[1]
    const lecture = first?.lectures[0]
    if (!first || !second || !lecture?.quiz) throw new Error('Expected Module 1.1 with a lecture')

    let currentTime = 1_700_000_000_000
    const api = createMemoryApiClient({
      now: () => {
        currentTime += 1_000
        return currentTime
      },
    })

    render(
      <ApiProvider client={api}>
        <AppStateProvider>
          <MemoryRouter initialEntries={['/acts']}>
            <Routes>
              <Route path="/acts" element={<ActsCourseMapPage />} />
              <Route path="/lecture/:lectureId" element={<LecturePage />} />
              <Route
                path="/exercise/:exerciseId"
                element={<ExercisePage now={() => currentTime} />}
              />
            </Routes>
          </MemoryRouter>
        </AppStateProvider>
      </ApiProvider>
    )

    expect(within(screen.getByRole('note')).getByText('Preview')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: lecture.title }))
    expect(screen.getByRole('heading', { level: 1, name: lecture.title })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByText('Written brief')).toBeInTheDocument()
    })
    expect(screen.getByText(/treats operations as an engineering problem/)).toBeInTheDocument()

    for (const question of lecture.quiz) {
      const correct = question.options.find((option) => option.id === question.correctOptionId)
      if (!correct) throw new Error(`Expected a correct option for ${question.id}`)
      await user.click(screen.getByRole('radio', { name: correct.label }))
    }
    await user.click(screen.getByRole('button', { name: 'Check answers' }))
    await waitFor(() => {
      expect(screen.getByText('Quiz passed')).toBeInTheDocument()
    })

    await user.click(
      screen.getByRole('link', { name: `Start practice: ${lecture.exercise.title}` })
    )
    expect(
      screen.getByRole('heading', { level: 1, name: lecture.exercise.title })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(screen.getByText('1 simulated cluster symptom is still active.')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Reconcile cluster' }))
    await waitFor(() => {
      expect(screen.getByText('All simulated cluster symptoms have cleared.')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeInTheDocument()
    })

    await user.click(
      within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByRole('link', {
        name: 'Course map',
      })
    )
    expect(within(moduleCard(first)).getByText('Unlocked')).toBeInTheDocument()
    expect(within(moduleCard(second)).getByText('Locked')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: first.outage.title }))
    await user.click(screen.getByRole('button', { name: 'Start exercise' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Roll back web' })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Restart exercise' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm restart' })
    )
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Attempt history' })).toBeInTheDocument()
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Roll back web' })).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Roll back web' }))
    await waitFor(() => {
      expect(screen.getByText('All simulated cluster symptoms have cleared.')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Submit attempt' }))
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Attempt passed' })).toBeInTheDocument()
    })

    await user.click(
      within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByRole('link', {
        name: 'Course map',
      })
    )
    expect(within(moduleCard(first)).getByText('Passed')).toBeInTheDocument()
    expect(within(moduleCard(second)).getByText('Unlocked')).toBeInTheDocument()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    const me = must(await api.getMe())
    expect(me.grades).toEqual([
      { exerciseId: lecture.exercise.id, outcome: 'passed' },
      { exerciseId: first.outage.id, outcome: 'passed' },
    ])
  }, 30_000)
})
