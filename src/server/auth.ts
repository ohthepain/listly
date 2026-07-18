import { betterAuth } from 'better-auth'
import { magicLink } from 'better-auth/plugins'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { prisma } from './db'
import {
  sendMagicLinkEmail,
  sendPasswordResetEmail,
  sendVerifyEmailEmail,
} from './email/ses'

const baseURL = process.env.BETTER_AUTH_URL ?? 'http://localhost:3021'
const secret =
  process.env.BETTER_AUTH_SECRET ?? 'dev-only-change-me-in-production'

function localhostOriginsForUrl(url: string): string[] {
  try {
    const u = new URL(url)
    if (u.hostname === 'localhost') {
      return u.port
        ? [url, `${u.protocol}//127.0.0.1:${u.port}`]
        : [url, `${u.protocol}//127.0.0.1`]
    }
    if (u.hostname === '127.0.0.1' && u.port) {
      return [url, `${u.protocol}//localhost:${u.port}`]
    }
    return [url]
  } catch {
    return [url]
  }
}

export function getTrustedOrigins(): string[] {
  const extra = (process.env.TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return [
    ...new Set([
      ...localhostOriginsForUrl(baseURL),
      ...localhostOriginsForUrl('http://127.0.0.1:3021'),
      ...extra.flatMap(localhostOriginsForUrl),
    ]),
  ]
}

export const auth = betterAuth({
  secret,
  baseURL,
  trustedOrigins: getTrustedOrigins(),
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerifyEmailEmail(user.email, url)
    },
  },
  emailAndPassword: {
    enabled: true,
    sendResetPassword: async ({ user, token }) => {
      const url = `${baseURL}/reset-password/${token}`
      await sendPasswordResetEmail(user.email, url)
    },
  },
  plugins: [
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        await sendMagicLinkEmail(email, url)
      },
    }),
  ],
})
