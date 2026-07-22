import { Link, createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import {
  AdminDbLayout,
  formatAdminTimestamp,
} from '../../../../components/admin/AdminDbLayout'
import {
  EMPTY_LISTING_SEARCH,
  fetchAdminDbUsers,
  type AdminDbUser,
} from '../../../../lib/admin-db-api'

export const Route = createFileRoute('/_main/admin/db/users')({
  component: AdminDbUsersPage,
})

const PAGE_SIZE = 50

function AdminDbUsersPage() {
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [users, setUsers] = useState<AdminDbUser[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query)
      setOffset(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  const load = useCallback(async () => {
    setLoading(true)
    setErr(null)
    try {
      const data = await fetchAdminDbUsers({
        q: debouncedQuery,
        limit: PAGE_SIZE,
        offset,
      })
      setUsers(data.users)
      setTotal(data.total)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load users')
      setUsers([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }, [debouncedQuery, offset])

  useEffect(() => {
    void load()
  }, [load])

  const page = Math.floor(offset / PAGE_SIZE) + 1
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <AdminDbLayout title="Database · Users">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[16rem] flex-1 text-sm">
          <span className="mb-1 block text-[var(--ink-soft)]">Search name or email</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search…"
            className="w-full rounded-lg border border-[var(--line)] px-3 py-2"
          />
        </label>
        <p className="text-sm text-[var(--ink-soft)]">
          {loading ? 'Loading…' : `${total} user${total === 1 ? '' : 's'}`}
        </p>
      </div>

      {err ? <p className="mt-4 text-sm text-red-600">{err}</p> : null}

      <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--line)]">
        <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
          <thead className="bg-[var(--surface)] text-[var(--ink-soft)]">
            <tr>
              <th className="px-3 py-2 font-medium">User</th>
              <th className="px-3 py-2 font-medium">Email verified</th>
              <th className="px-3 py-2 font-medium">Created</th>
              <th className="px-3 py-2 font-medium">Updated</th>
              <th className="px-3 py-2 font-medium">Portfolio</th>
              <th className="px-3 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {!loading && users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-[var(--ink-soft)]">
                  No users found.
                </td>
              </tr>
            ) : null}
            {users.map((user) => (
              <tr key={user.id} className="border-t border-[var(--line)]">
                <td className="px-3 py-3">
                  <div className="flex items-center gap-3">
                    {user.image ? (
                      <img
                        src={user.image}
                        alt=""
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)]">
                        {user.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium">{user.name}</p>
                      <p className="truncate text-xs text-[var(--ink-soft)]">{user.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">{user.emailVerified ? 'Yes' : 'No'}</td>
                <td className="px-3 py-3 text-xs text-[var(--ink-soft)]">
                  {formatAdminTimestamp(user.createdAt)}
                </td>
                <td className="px-3 py-3 text-xs text-[var(--ink-soft)]">
                  {formatAdminTimestamp(user.updatedAt)}
                </td>
                <td className="px-3 py-3">{user.portfolioListingCount}</td>
                <td className="px-3 py-3">
                  <Link
                    to="/admin/db/listings"
                    search={{ ...EMPTY_LISTING_SEARCH, portfolioUserId: user.id }}
                    className="text-[var(--accent)] underline"
                  >
                    Listings
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pageCount > 1 ? (
        <div className="mt-4 flex items-center justify-between text-sm">
          <button
            type="button"
            disabled={offset === 0 || loading}
            onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}
            className="rounded-lg border px-3 py-1.5 disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-[var(--ink-soft)]">
            Page {page} of {pageCount}
          </span>
          <button
            type="button"
            disabled={offset + PAGE_SIZE >= total || loading}
            onClick={() => setOffset((value) => value + PAGE_SIZE)}
            className="rounded-lg border px-3 py-1.5 disabled:opacity-50"
          >
            Next
          </button>
        </div>
      ) : null}
    </AdminDbLayout>
  )
}
