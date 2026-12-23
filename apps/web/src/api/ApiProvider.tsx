import type { ReactNode } from 'react'

import { ApiContext } from './apiContext'
import type { ApiClient } from './client'

export type ApiProviderProps = {
  readonly client: ApiClient
  readonly children: ReactNode
}

export function ApiProvider({ client, children }: ApiProviderProps) {
  return <ApiContext.Provider value={client}>{children}</ApiContext.Provider>
}
