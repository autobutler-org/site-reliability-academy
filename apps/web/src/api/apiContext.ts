import { createContext } from 'react'

import type { ApiClient } from './client'

export const ApiContext = createContext<ApiClient | undefined>(undefined)

export const SignInUrlContext = createContext<string | undefined>(undefined)
