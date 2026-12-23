import { useContext } from 'react'

import { SignInUrlContext } from './apiContext'

export function useSignInUrl(): string | undefined {
  return useContext(SignInUrlContext)
}
