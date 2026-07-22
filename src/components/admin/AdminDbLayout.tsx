import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { EMPTY_LISTING_SEARCH } from '../../lib/admin-db-api'

type AdminDbLayoutProps = {
  title: string
  children: ReactNode
}

export function AdminDbLayout({ title, children }: AdminDbLayoutProps) {
  return (
    <main className="mx-auto max-w-6xl p-8">
      <p className="mb-2 text-sm">
        <Link to="/admin" className="underline">
          ← Admin
        </Link>
      </p>
      <h1 className="text-2xl font-bold">{title}</h1>
      <nav className="mt-4 flex flex-wrap gap-2 border-b border-[var(--line)] pb-3 text-sm">
        <Link
          to="/admin/db/users"
          className="rounded-lg px-3 py-1.5 hover:bg-black/[0.04]"
          activeProps={{ className: 'rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 font-medium' }}
        >
          Users
        </Link>
        <Link
          to="/admin/db/listings"
          search={EMPTY_LISTING_SEARCH}
          className="rounded-lg px-3 py-1.5 hover:bg-black/[0.04]"
          activeProps={{ className: 'rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 font-medium' }}
        >
          Listings
        </Link>
      </nav>
      <div className="mt-6">{children}</div>
    </main>
  )
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString()
}

export function formatAdminTimestamp(iso: string): string {
  return formatWhen(iso)
}
