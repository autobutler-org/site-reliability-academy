import { useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router'

import { assertNever } from '@sra/domain/exhaustive'

import { ApiProvider, createApiConnection, parseApiConfig, type ApiConnection } from '../api'
import { ProgressProvider } from '../progress/react'
import type { ProgressStore } from '../progress/store'
import {
  AppStateProvider,
  loadAppState,
  selectSavedAttempts,
  selectSavedGradeRecords,
  type StorageLike,
} from '../state'
import styles from './App.module.css'
import { Header } from './Header'
import { ACADEMY_ROUTES, type AcademyRoute } from './routes'

export type AppProps = {
  readonly store: ProgressStore
  readonly connection?: ApiConnection
  readonly appStorage?: StorageLike
}

function ScrollToTop() {
  const { pathname } = useLocation()
  // Braces matter: newer Chromium returns a Promise from scrollTo, and an effect that returns a
  // non-function crashes React on cleanup ("destroy is not a function").
  useEffect(() => {
    window.scrollTo?.(0, 0)
  }, [pathname])
  return null
}

function routeElement(route: AcademyRoute) {
  switch (route.kind) {
    case 'page': {
      const Page = route.component
      return <Page />
    }
    case 'redirect':
      return <Navigate to={route.to} replace />
    default:
      return assertNever(route)
  }
}

export function AcademyRoutes() {
  return (
    <Routes>
      {ACADEMY_ROUTES.map((route) => (
        <Route key={route.path} path={route.path} element={routeElement(route)} />
      ))}
    </Routes>
  )
}

function connectionFromEnv(env: unknown, appStorage: StorageLike | undefined): ApiConnection {
  const config = parseApiConfig(env)
  if (config.kind === 'err') {
    console.error(
      'VITE_API_BASE_URL is not usable, so the academy is running without an API:',
      config.error.map((issue) => issue.message).join('; ')
    )
  }
  const saved = loadAppState(appStorage).state
  return createApiConnection(config.kind === 'ok' ? config.value : { mode: 'memory' }, {
    fetch: (input, init) => fetch(input, init),
    now: () => Date.now(),
    savedAttempts: selectSavedAttempts(saved),
    savedGradeRecords: selectSavedGradeRecords(saved),
  })
}

/** The academy shell (index.html): landing, course map, lessons. The game lives on play.html. */
export function App({ store, connection, appStorage }: AppProps) {
  const [configured] = useState(() => connectionFromEnv(import.meta.env, appStorage))
  const { client, signInUrl } = connection ?? configured

  return (
    <ApiProvider client={client} signInUrl={signInUrl}>
      <AppStateProvider storage={appStorage} bootstrapSession={signInUrl !== undefined}>
        <ProgressProvider store={store}>
          <HashRouter>
            <ScrollToTop />
            <a
              href="#main"
              className={styles.skipLink}
              onClick={(event) => {
                event.preventDefault()
                document.getElementById('main')?.focus()
              }}
            >
              Skip to content
            </a>
            <Header />
            <main id="main" tabIndex={-1} className={styles.main}>
              <AcademyRoutes />
            </main>
          </HashRouter>
        </ProgressProvider>
      </AppStateProvider>
    </ApiProvider>
  )
}
