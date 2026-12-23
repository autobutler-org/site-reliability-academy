import { useContext } from 'react'

import { ApiContext } from './apiContext'
import type { ApiClient } from './client'

export function useApi(): ApiClient {
  const client = useContext(ApiContext)
  if (!client) throw new Error('useApi needs an <ApiProvider>')
  return client
}
