import { useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router'

import { assertNever } from '@sra/domain/exhaustive'

import { ApiProvider, createMemoryApiClient, type ApiClient } from '../api'
import { ProgressProvider } from '../progress/react'
import type { ProgressStore } from '../progress/store'
import { AppStateProvider, type StorageLike } from '../state'
import styles from './App.module.css'
import { Header } from './Header'
import { ACADEMY_ROUTES, type AcademyRoute } from './routes'

export type AppProps = {
  readonly store: ProgressStore
  readonly api?: ApiClient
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

/** The academy shell (index.html): landing, course map, lessons. The game lives on play.html. */
export function App({ store, api, appStorage }: AppProps) {
  const [defaultApi] = useState(() => createMemoryApiClient({ now: () => Date.now() }))
  const client = api ?? defaultApi

  return (
    <ApiProvider client={client}>
      <AppStateProvider storage={appStorage}>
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
