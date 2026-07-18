import { createAuthClient } from 'better-auth/react'
import { magicLinkClient } from 'better-auth/client/plugins'

const baseURL =
  typeof window !== 'undefined'
    ? window.location.origin
    : 'http://localhost:3021'

export const authClient = createAuthClient({
  baseURL,
  basePath: '/api/auth',
  plugins: [magicLinkClient()],
  fetchOptions: {
    credentials: 'include',
  },
})

export const { signIn, signOut, useSession } = authClient
