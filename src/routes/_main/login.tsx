import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { signIn, useSession } from '../../lib/auth-client'

export const Route = createFileRoute('/_main/login')({
  component: LoginPage,
})

function GoogleIcon() {
  return (
    <svg aria-hidden className="h-5 w-5" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

function LoginPage() {
  const navigate = useNavigate()
  const { data: session, isPending } = useSession()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!isPending && session?.user) {
      void navigate({ to: '/' })
    }
  }, [isPending, session?.user, navigate])

  const handleGoogle = async () => {
    setError(null)
    setBusy(true)
    try {
      await signIn.social({
        provider: 'google',
        callbackURL: '/',
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Google sign-in failed')
      setBusy(false)
    }
  }

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    setError(null)
    setBusy(true)
    try {
      await signIn.magicLink({
        email: email.trim(),
        callbackURL: '/',
      })
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send sign-in link')
    } finally {
      setBusy(false)
    }
  }

  if (isPending || session?.user) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <p className="text-sm text-[var(--ink-soft)]">Loading…</p>
      </main>
    )
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[linear-gradient(180deg,#fff 0%,#fafafa 100%)] p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="text-sm font-semibold tracking-tight text-[var(--accent)]">
            Listly
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">
            Sign in
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            Save portfolio listings and sync across devices
          </p>
        </div>

        <div className="space-y-4 rounded-2xl border border-[var(--line)] bg-white p-6 shadow-sm">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogle()}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-medium hover:bg-black/[0.03] disabled:opacity-60"
          >
            <GoogleIcon />
            Continue with Google
          </button>

          <div className="flex items-center gap-3 text-xs text-[var(--ink-soft)]">
            <span className="h-px flex-1 bg-[var(--line)]" />
            or
            <span className="h-px flex-1 bg-[var(--line)]" />
          </div>

          {sent ? (
            <p className="rounded-xl bg-green-50 px-3 py-3 text-sm text-green-800">
              Check your email for a sign-in link.
            </p>
          ) : (
            <form onSubmit={(e) => void handleMagicLink(e)} className="space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-[var(--ink-soft)]">
                  Email
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[var(--line)] px-3 py-2.5 text-sm outline-none focus:border-[var(--ink)]"
                />
              </label>
              <button
                type="submit"
                disabled={busy || !email.trim()}
                className="w-full rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
              >
                {busy ? 'Sending…' : 'Email me a sign-in link'}
              </button>
            </form>
          )}

          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-[var(--ink-soft)]">
          <Link to="/" className="underline hover:text-[var(--ink)]">
            Back to map
          </Link>
        </p>
      </div>
    </main>
  )
}
