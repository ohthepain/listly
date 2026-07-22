import { Link } from '@tanstack/react-router'
import { LayoutGrid, LogIn, LogOut, Settings2, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { signOut, useSession } from '../lib/auth-client'

export function ProfileMenu() {
  const { data: session, isPending } = useSession()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const user = session?.user

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={
          isPending
            ? 'Account menu'
            : user
              ? `${user.name ?? user.email ?? 'Account'} menu`
              : 'Account menu'
        }
        className="rounded-full border border-[var(--line)] bg-white p-1 text-sm hover:bg-black/[0.03]"
      >
        {user?.image ? (
          <img
            src={user.image}
            alt=""
            className="h-8 w-8 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
            {isPending ? (
              <span className="text-xs">…</span>
            ) : (
              <User className="h-4 w-4" />
            )}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-xl border border-[var(--line)] bg-white py-1 shadow-lg"
        >
          {user ? (
            <>
              <div className="border-b border-[var(--line)] px-3 py-2">
                <p className="truncate text-sm font-medium">{user.name}</p>
                <p className="truncate text-xs text-[var(--ink-soft)]">
                  {user.email}
                </p>
              </div>
              <Link
                to="/portfolio"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-black/[0.03]"
              >
                <LayoutGrid className="h-4 w-4 text-[var(--ink-soft)]" />
                Portfolio
              </Link>
              <Link
                to="/admin"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-black/[0.03]"
              >
                <Settings2 className="h-4 w-4 text-[var(--ink-soft)]" />
                Admin
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  void signOut()
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-black/[0.03]"
              >
                <LogOut className="h-4 w-4 text-[var(--ink-soft)]" />
                Sign out
              </button>
            </>
          ) : (
            <Link
              to="/login"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-black/[0.03]"
            >
              <LogIn className="h-4 w-4 text-[var(--ink-soft)]" />
              Log in
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
