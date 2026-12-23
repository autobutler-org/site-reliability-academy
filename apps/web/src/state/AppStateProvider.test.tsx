import { StrictMode } from 'react'
import { loadOutline } from '@sra/content/outline'
import type { ExerciseId } from '@sra/domain/contract'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ApiProvider } from '../api/ApiProvider'
import { createMemoryApiClient } from '../api/memory'
import { PROGRESS_KEY } from '../progress/progress'
import { AppStateProvider } from './AppStateProvider'
import { getExerciseState, selectActiveAttempt } from './selectors'
import { browserStorage, type StorageLike } from './storage'
import { useAppDispatch, useAppState } from './useAppState'

const createFakeStorage = (
  initial: Readonly<Record<string, string>> = {}
): StorageLike & { readonly data: Record<string, string> } => {
  const data: Record<string, string> = { ...initial }
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value
    },
    removeItem: (key) => {
      delete data[key]
    },
  }
}

function ExerciseHarness({ exerciseId }: { readonly exerciseId: ExerciseId }) {
  const state = useAppState()
  const dispatch = useAppDispatch()
  const exercise = getExerciseState(state, exerciseId)
  const attempt = selectActiveAttempt(state, exerciseId)

  return (
    <div>
      <output data-testid="session">
        {state.session.status === 'signed_in'
          ? state.session.learner.displayName
          : state.session.status}
      </output>
      <output data-testid="attempt-status">{attempt ? attempt.state.status : 'none'}</output>
      <output data-testid="attempt-id">{attempt ? attempt.id : 'none'}</output>
      <output data-testid="draft-note">{exercise.draftNote}</output>
      <output data-testid="grades-count">{String(state.grades.length)}</output>
      <button type="button" onClick={() => dispatch({ type: 'session_requested' })}>
        Load session
      </button>
      <button
        type="button"
        onClick={() =>
          dispatch({
            type: 'draft_note_changed',
            exerciseId,
            note: 'Learner investigation notes',
          })
        }
      >
        Save note
      </button>
      <button
        type="button"
        onClick={() => dispatch({ type: 'attempt_start_requested', exerciseId })}
      >
        Start
      </button>
      <button
        type="button"
        onClick={() => dispatch({ type: 'attempt_restart_requested', exerciseId })}
      >
        Restart
      </button>
      <button
        type="button"
        onClick={() => dispatch({ type: 'attempt_submit_requested', exerciseId })}
      >
        Submit
      </button>
    </div>
  )
}

function StateOnlyReader() {
  useAppState()
  return null
}

function DispatchOnlyReader() {
  useAppDispatch()
  return null
}

describe('AppStateProvider and React hooks', () => {
  const outline = loadOutline()
  if (outline.kind === 'err') throw new Error('Expected course outline to load')
  const exerciseId = outline.value.acts[0]?.modules[0]?.outage.id
  if (!exerciseId) throw new Error('Expected first module outage exercise id')

  it('runs the reducer and effect interpreter under StrictMode and restores persisted state across remounts', async () => {
    const user = userEvent.setup()
    const savedProgress = JSON.stringify({
      version: 1,
      lessons: { 'inkwell-boxes': { checked: ['a'], completedAt: '2026-11-20T10:00:00.000Z' } },
    })
    const storage = createFakeStorage({ [PROGRESS_KEY]: savedProgress })
    const api = createMemoryApiClient()

    const { unmount } = render(
      <StrictMode>
        <ApiProvider client={api}>
          <AppStateProvider storage={storage}>
            <ExerciseHarness exerciseId={exerciseId} />
          </AppStateProvider>
        </ApiProvider>
      </StrictMode>
    )

    await user.click(screen.getByRole('button', { name: 'Load session' }))
    await waitFor(() => {
      expect(screen.getByTestId('session')).toHaveTextContent('Local Learner')
    })

    await user.click(screen.getByRole('button', { name: 'Save note' }))
    expect(screen.getByTestId('draft-note')).toHaveTextContent('Learner investigation notes')

    await user.click(screen.getByRole('button', { name: 'Start' }))
    await waitFor(() => {
      expect(screen.getByTestId('attempt-status')).toHaveTextContent('running')
    })
    const firstAttemptId = screen.getByTestId('attempt-id').textContent

    await user.click(screen.getByRole('button', { name: 'Restart' }))
    await waitFor(() => {
      expect(screen.getByTestId('attempt-id')).not.toHaveTextContent(firstAttemptId ?? '')
    })
    expect(screen.getByTestId('draft-note')).toHaveTextContent('Learner investigation notes')

    await user.click(screen.getByRole('button', { name: 'Submit' }))
    await waitFor(() => {
      expect(screen.getByTestId('attempt-status')).toHaveTextContent('graded')
    })
    expect(screen.getByTestId('grades-count')).toHaveTextContent('1')

    unmount()

    render(
      <StrictMode>
        <ApiProvider client={api}>
          <AppStateProvider storage={storage}>
            <ExerciseHarness exerciseId={exerciseId} />
          </AppStateProvider>
        </ApiProvider>
      </StrictMode>
    )

    expect(screen.getByTestId('session')).toHaveTextContent('anonymous')
    expect(screen.getByTestId('attempt-status')).toHaveTextContent('graded')
    expect(screen.getByTestId('draft-note')).toHaveTextContent('Learner investigation notes')
    expect(screen.getByTestId('grades-count')).toHaveTextContent('1')
    expect(storage.data[PROGRESS_KEY]).toBe(savedProgress)
  })

  it('exposes browserStorage in a browser environment', () => {
    expect(browserStorage()).toBe(window.localStorage)
  })

  it('throws when useAppState or useAppDispatch is called outside AppStateProvider', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(() => render(<StateOnlyReader />)).toThrow('useAppState needs an <AppStateProvider>')
      expect(() => render(<DispatchOnlyReader />)).toThrow(
        'useAppDispatch needs an <AppStateProvider>'
      )
    } finally {
      errorSpy.mockRestore()
    }
  })
})
