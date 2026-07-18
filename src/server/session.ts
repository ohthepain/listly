import { auth } from './auth'

export async function getSessionUserId(
  headers: Headers,
): Promise<string | null> {
  const session = await auth.api.getSession({ headers })
  return session?.user.id ?? null
}

export async function requireSessionUserId(
  headers: Headers,
): Promise<string | Response> {
  const userId = await getSessionUserId(headers)
  if (!userId) {
    return new Response('Unauthorized', { status: 401 })
  }
  return userId
}
