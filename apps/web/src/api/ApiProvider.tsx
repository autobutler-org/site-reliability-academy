import type { ReactNode } from 'react'

import { ApiContext, SignInUrlContext } from './apiContext'
import type { ApiClient } from './client'

export type ApiProviderProps = {
  readonly client: ApiClient
  readonly signInUrl?: string
  readonly children: ReactNode
}

export function ApiProvider({ client, signInUrl, children }: ApiProviderProps) {
  return (
    <ApiContext.Provider value={client}>
      <SignInUrlContext.Provider value={signInUrl}>{children}</SignInUrlContext.Provider>
    </ApiContext.Provider>
  )
}
