import { Link, createFileRoute } from '@tanstack/react-router'
import { ExternalLink, Plus, Radar, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { AddPortfolioListingModal } from '../../components/AddPortfolioListingModal'
import { JobOutputModal } from '../../components/JobOutputModal'
import { ProfileMenu } from '../../components/ProfileMenu'
import { useSession } from '../../lib/auth-client'
import {
  enqueueDiscoverNearby,
  fetchPortfolio,
  removePortfolioListing,
} from '../../lib/api'
import { usePortfolioStore } from '../../stores/portfolio'

export const Route = createFileRoute('/_main/portfolio')({
  component: PortfolioPage,
})

function PortfolioPage() {
  const { data: session, isPending: sessionPending } = useSession()
  const items = usePortfolioStore((s) => s.items)
  const loading = usePortfolioStore((s) => s.loading)
  const error = usePortfolioStore((s) => s.error)
  const setItems = usePortfolioStore((s) => s.setItems)
  const addItem = usePortfolioStore((s) => s.addItem)
  const removeItem = usePortfolioStore((s) => s.removeItem)
  const setLoading = usePortfolioStore((s) => s.setLoading)
  const setError = usePortfolioStore((s) => s.setError)
  const [modalOpen, setModalOpen] = useState(false)
  const [discoveringId, setDiscoveringId] = useState<string | null>(null)
  const [discoverMessage, setDiscoverMessage] = useState<string | null>(null)
  const [discoverJobId, setDiscoverJobId] = useState<string | null>(null)
  const [discoverJobModalOpen, setDiscoverJobModalOpen] = useState(false)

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

  const handleRemove = async (id: string) => {
    try {
      await removePortfolioListing(id)
      removeItem(id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to remove listing')
    }
  }

  const handleDiscoverNearby = async (listingId: string) => {
    setDiscoveringId(listingId)
    setDiscoverMessage(null)
    setError(null)
    try {
      const { jobId } = await enqueueDiscoverNearby(listingId)
      setDiscoverJobId(jobId)
      setDiscoverJobModalOpen(true)
      setDiscoverMessage(
        'Comp discovery queued — open job output to watch progress and see how many listings were found.',
      )
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Failed to queue nearby discovery',
      )
    } finally {
      setDiscoveringId(null)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--surface)]">
      <header className="flex items-center justify-between gap-4 border-b border-[var(--line)] bg-white px-4 py-3">
        <div>
          <h1 className="text-lg font-semibold">Portfolio</h1>
          <p className="text-xs text-[var(--ink-soft)]">
            Manage the listings you own or track closely
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="hidden text-sm text-[var(--ink-soft)] underline sm:inline"
          >
            Back to map
          </Link>
          <ProfileMenu />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        {sessionPending && (
          <p className="text-sm text-[var(--ink-soft)]">Loading…</p>
        )}

        {!sessionPending && !session?.user && (
          <div className="rounded-2xl border border-[var(--line)] bg-white p-6 text-center">
            <p className="mb-4 text-sm text-[var(--ink-soft)]">
              Sign in to manage your portfolio listings.
            </p>
            <Link
              to="/login"
              className="inline-flex rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
            >
              Log in
            </Link>
          </div>
        )}

        {session?.user && (
          <>
            <div className="mb-4 flex items-center justify-between gap-3">
              <p className="text-sm text-[var(--ink-soft)]">
                {items.length === 0
                  ? 'No listings yet'
                  : `${items.length} listing${items.length === 1 ? '' : 's'}`}
              </p>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
              >
                <Plus className="h-4 w-4" />
                Add listing
              </button>
            </div>

            {error && (
              <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}

            {discoverMessage && (
              <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--ink)]">
                <p>{discoverMessage}</p>
                {discoverJobId ? (
                  <button
                    type="button"
                    onClick={() => setDiscoverJobModalOpen(true)}
                    className="rounded-lg border border-[var(--line)] bg-white px-3 py-1 text-sm font-medium"
                  >
                    View job output
                  </button>
                ) : null}
              </div>
            )}

            {loading && items.length === 0 && (
              <p className="text-sm text-[var(--ink-soft)]">Loading portfolio…</p>
            )}

            {!loading && items.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[var(--line)] bg-white p-8 text-center">
                <p className="mb-4 text-sm text-[var(--ink-soft)]">
                  Add an Airbnb listing URL to start tracking your properties.
                </p>
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
                >
                  <Plus className="h-4 w-4" />
                  Add listing
                </button>
              </div>
            )}

            <ul className="space-y-3">
              {items.map((item) => {
                const label = item.nickname ?? item.listing.title
                return (
                  <li
                    key={item.id}
                    className="flex gap-4 rounded-2xl border border-[var(--line)] bg-white p-4"
                  >
                    <img
                      src={
                        item.listing.imageUrl ??
                        'https://picsum.photos/seed/fallback/96/96'
                      }
                      alt=""
                      className="h-20 w-20 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-semibold">{label}</h2>
                      <p className="mt-1 truncate text-sm text-[var(--ink-soft)]">
                        {item.listing.address || 'Address unavailable'}
                      </p>
                      {item.listing.url && (
                        <a
                          href={item.listing.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-sm text-[var(--accent)] underline"
                        >
                          View on Airbnb
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={discoveringId === item.listing.id}
                        onClick={() => void handleDiscoverNearby(item.listing.id)}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm disabled:opacity-60"
                      >
                        <Radar className="h-3.5 w-3.5" />
                        {discoveringId === item.listing.id
                          ? 'Queueing…'
                          : 'Find nearby comps'}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemove(item.id)}
                      aria-label={`Remove ${label}`}
                      className="self-start rounded-lg p-2 text-[var(--ink-soft)] hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </main>

      <AddPortfolioListingModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onAdded={(item) => {
          addItem(item)
          setError(null)
        }}
      />

      {discoverJobId && discoverJobModalOpen ? (
        <JobOutputModal
          jobId={discoverJobId}
          queue="discover_nearby_listings"
          onClose={() => setDiscoverJobModalOpen(false)}
        />
      ) : null}
    </div>
  )
}
