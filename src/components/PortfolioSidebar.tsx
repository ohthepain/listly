import { Link } from '@tanstack/react-router'
import { Settings2 } from 'lucide-react'
import { useCallback, useEffect } from 'react'
import { useSession } from '../lib/auth-client'
import {
  boundsContainsPoint,
  fetchPortfolio,
} from '../lib/api'
import { useListingsStore } from '../stores/listings'
import { useMapViewportStore } from '../stores/map-viewport'
import { usePortfolioStore } from '../stores/portfolio'

export function PortfolioSidebar() {
  const { data: session, isPending: sessionPending } = useSession()
  const items = usePortfolioStore((s) => s.items)
  const selectedPortfolioId = usePortfolioStore((s) => s.selectedPortfolioId)
  const loading = usePortfolioStore((s) => s.loading)
  const error = usePortfolioStore((s) => s.error)
  const setItems = usePortfolioStore((s) => s.setItems)
  const setSelectedPortfolioId = usePortfolioStore((s) => s.setSelectedPortfolioId)
  const setLoading = usePortfolioStore((s) => s.setLoading)
  const setError = usePortfolioStore((s) => s.setError)
  const setSelectedListingId = useListingsStore((s) => s.setSelectedId)
  const bounds = useMapViewportStore((s) => s.bounds)
  const setFlyToTarget = useMapViewportStore((s) => s.setFlyToTarget)

  const loadPortfolio = useCallback(async () => {
    if (!session?.user) return
    setLoading(true)
    setError(null)
    try {
      setItems(await fetchPortfolio())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load portfolio')
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [session?.user, setItems, setLoading, setError])

  useEffect(() => {
    void loadPortfolio()
  }, [loadPortfolio])

  const handleSelect = (item: (typeof items)[number]) => {
    setSelectedPortfolioId(item.id)
    setSelectedListingId(item.listing.id)

    const { latitude, longitude, id } = item.listing
    if (latitude == null || longitude == null) return

    const inView =
      bounds != null && boundsContainsPoint(bounds, latitude, longitude)
    if (!inView) {
      setFlyToTarget({ listingId: id, latitude, longitude })
    }
  }

  return (
    <aside className="portfolio-sidebar flex h-full w-72 shrink-0 flex-col border-r border-[var(--line)] bg-white">
      <div className="flex items-start justify-between gap-2 border-b border-[var(--line)] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Your portfolio</h2>
          <p className="text-xs text-[var(--ink-soft)]">
            Tap a listing to focus the map
          </p>
        </div>
        {session?.user && (
          <Link
            to="/portfolio"
            className="rounded-lg p-1.5 text-[var(--ink-soft)] hover:bg-black/[0.05]"
            title="Manage portfolio"
          >
            <Settings2 className="h-4 w-4" />
          </Link>
        )}
      </div>

      {sessionPending && (
        <p className="px-4 py-3 text-sm text-[var(--ink-soft)]">Loading…</p>
      )}

      {!sessionPending && !session?.user && (
        <div className="border-b border-[var(--line)] px-4 py-3">
          <p className="mb-2 text-sm text-[var(--ink-soft)]">
            Sign in to see your portfolio on the map.
          </p>
          <Link
            to="/login"
            className="inline-flex w-full items-center justify-center rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-medium text-white"
          >
            Log in
          </Link>
        </div>
      )}

      {error && (
        <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {session?.user && loading && items.length === 0 && (
          <p className="px-4 py-3 text-sm text-[var(--ink-soft)]">Loading…</p>
        )}

        {session?.user && !loading && items.length === 0 && (
          <div className="px-4 py-3">
            <p className="text-sm text-[var(--ink-soft)]">
              No portfolio listings yet.
            </p>
            <Link
              to="/portfolio"
              className="mt-2 inline-block text-sm font-medium text-[var(--accent)] underline"
            >
              Add listings
            </Link>
          </div>
        )}

        <ul className="divide-y divide-[var(--line)]">
          {items.map((item) => {
            const label = item.nickname ?? item.listing.title
            const selected = selectedPortfolioId === item.id
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleSelect(item)}
                  className={`portfolio-item flex w-full items-start gap-3 px-4 py-3 text-left ${selected ? 'bg-[var(--accent-soft)]' : 'hover:bg-black/[0.03]'}`}
                >
                  <img
                    src={
                      item.listing.imageUrl ??
                      'https://picsum.photos/seed/fallback/64/64'
                    }
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-lg object-cover"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {label}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-[var(--ink-soft)]">
                      {item.listing.address || 'Address unavailable'}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </aside>
  )
}
