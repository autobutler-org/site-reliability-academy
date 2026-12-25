import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { ApiProvider, createMemoryApiClient } from '../api'
import { INKWELL_BOXES } from '../course/lessons/phase1'
import { ProgressProvider } from '../progress/react'
import { createProgressStore, type StorageLike } from '../progress/store'
import { AppStateProvider } from '../state'
import { AcademyRoutes } from './App'
import { ACADEMY_ROUTES } from './routes'

function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function renderRoute(initialEntry: string) {
  const store = createProgressStore(memoryStorage())
  const api = createMemoryApiClient()
  return render(
    <ApiProvider client={api}>
      <AppStateProvider>
        <ProgressProvider store={store}>
          <MemoryRouter initialEntries={[initialEntry]}>
            <AcademyRoutes />
          </MemoryRouter>
        </ProgressProvider>
      </AppStateProvider>
    </ApiProvider>
  )
}

describe('ACADEMY_ROUTES', () => {
  it('declares every expected path once with the catch-all last', () => {
    const paths = ACADEMY_ROUTES.map((route) => route.path)
    expect(new Set(paths).size).toBe(paths.length)
    expect(paths).toEqual([
      '/',
      '/course',
      '/course/:trackId',
      '/acts',
      '/acts/:actId/review',
      '/lecture/:lectureId',
      '/exercise/:exerciseId',
      '/lesson/:lessonId',
      '/placement/:unitId',
      '/progress',
      '/portfolio',
      '/account',
      '*',
    ])
    expect(ACADEMY_ROUTES.at(-1)).toMatchObject({ kind: 'page', path: '*' })
  })

  it('redirects /course to the default track', () => {
    const courseRedirect = ACADEMY_ROUTES.find((route) => route.path === '/course')
    expect(courseRedirect).toEqual({
      kind: 'redirect',
      path: '/course',
      to: '/course/practitioner',
    })
  })
})

describe('AcademyRoutes', () => {
  it('renders the landing page at /', () => {
    renderRoute('/')
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Learn Site Reliability Engineering by doing the job',
      })
    ).toBeInTheDocument()
  })

  it('redirects /course to the Practitioner course map', () => {
    renderRoute('/course')
    expect(screen.getByRole('heading', { level: 1, name: 'Practitioner' })).toBeInTheDocument()
  })

  it('renders a track course map at /course/:trackId', () => {
    renderRoute('/course/everyone')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Reliability for Everyone' })
    ).toBeInTheDocument()
  })

  it('renders the acts-and-modules course map at /acts', () => {
    renderRoute('/acts')
    expect(screen.getByRole('heading', { level: 1, name: 'Course map' })).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(/preview/i)
  })

  it('renders an exercise page at /exercise/:exerciseId', () => {
    renderRoute('/exercise/outage-1-1')
    expect(screen.getByRole('heading', { level: 1, name: 'Module 1.1 outage' })).toBeInTheDocument()
  })

  it('renders the lecture page route at /lecture/:lectureId', () => {
    renderRoute('/lecture/unknown-lecture')
    expect(screen.getByRole('heading', { level: 1, name: 'Lecture not found' })).toBeInTheDocument()
  })

  it('renders an existing bookmarked lesson at /lesson/:lessonId', () => {
    renderRoute('/lesson/inkwell-boxes?track=practitioner')
    expect(screen.getByRole('heading', { level: 1, name: INKWELL_BOXES.title })).toBeInTheDocument()
  })

  it('renders the progress page at /progress', () => {
    renderRoute('/progress')
    expect(screen.getByRole('heading', { level: 1, name: 'Your progress' })).toBeInTheDocument()
  })

  it('renders the not-found page for unknown paths', () => {
    renderRoute('/does-not-exist')
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
  })
})
