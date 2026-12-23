import { render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { ApiProvider } from './ApiProvider'
import { createHttpApiClient } from './http'
import { createMemoryApiClient } from './memory'
import { useApi } from './useApi'

function LearnerBadge() {
  const api = useApi()
  const [label, setLabel] = useState('idle')

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          void api.getMe().then((result) => {
            setLabel(result.kind === 'ok' ? result.value.learner.displayName : result.error.code)
          })
        }}
      >
        Load learner
      </button>
      <output>{label}</output>
    </div>
  )
}

describe('ApiProvider and useApi', () => {
  it('provides the in-memory ApiClient to nested components', async () => {
    const client = createMemoryApiClient()
    render(
      <ApiProvider client={client}>
        <LearnerBadge />
      </ApiProvider>
    )

    screen.getByRole('button', { name: 'Load learner' }).click()
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Local Learner')
    })
  })

  it('works identically when given an HTTP ApiClient', async () => {
    const client = createHttpApiClient({
      baseUrl: 'https://graupel-api.test',
      now: () => 0,
      fetch: async () =>
        new Response(
          JSON.stringify({
            learner: { id: 'learner-http', displayName: 'Grace Hopper', seed: 7 },
            grades: [],
          }),
          { status: 200 }
        ),
    })
    render(
      <ApiProvider client={client}>
        <LearnerBadge />
      </ApiProvider>
    )

    screen.getByRole('button', { name: 'Load learner' }).click()
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Grace Hopper')
    })
  })

  it('throws when useApi is called outside an ApiProvider', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(() => render(<LearnerBadge />)).toThrow('useApi needs an <ApiProvider>')
    } finally {
      errorSpy.mockRestore()
    }
  })
})
