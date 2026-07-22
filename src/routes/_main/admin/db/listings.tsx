import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import {
  AdminDbLayout,
  formatAdminTimestamp,
} from '../../../../components/admin/AdminDbLayout'
import {
  AdminDualRangeFilter,
} from '../../../../components/admin/AdminDualRangeFilter'
import {
  ADMIN_PLACE_KIND_OPTIONS,
  ALL_LOCATION,
  EMPTY_LISTING_SEARCH,
  fetchAdminDbListingFacets,
  fetchAdminDbListings,
  parseListingSearch,
  parsePlaceKindsValue,
  togglePlaceKind,
  type AdminDbListing,
  type AdminDbListingSearch,
  type AdminPlaceKind,
} from '../../../../lib/admin-db-api'

export const Route = createFileRoute('/_main/admin/db/listings')({
  validateSearch: (search) => parseListingSearch(search),
  component: AdminDbListingsPage,
})

const PAGE_SIZE = 50

function FilterField({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs text-[var(--ink-soft)]">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-[var(--line)] px-2.5 py-1.5"
      />
    </label>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: string[]
  disabled?: boolean
}) {
  return (
    <label className="block min-w-0 text-sm">
      <span className="mb-1 block text-xs text-[var(--ink-soft)]">{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-[var(--line)] px-2.5 py-1.5 disabled:opacity-50"
      >
        <option value={ALL_LOCATION}>All</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  )
}

function locationLabel(listing: AdminDbListing): string {
  return [listing.neighborhood, listing.city, listing.country].filter(Boolean).join(', ') || '—'
}

function AdminDbListingsPage() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [form, setForm] = useState<AdminDbListingSearch>(search)
  const [offset, setOffset] = useState(0)
  const [listings, setListings] = useState<AdminDbListing[]>([])
  const [total, setTotal] = useState(0)
  const [portfolioUser, setPortfolioUser] = useState<{
    id: string
    name: string
    email: string
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [countries, setCountries] = useState<string[]>([])
  const [cities, setCities] = useState<string[]>([])
  const [neighborhoods, setNeighborhoods] = useState<string[]>([])

  const patchForm = (patch: Partial<AdminDbListingSearch>) => {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  useEffect(() => {
    let cancelled = false
    void fetchAdminDbListingFacets({})
      .then((facets) => {
        if (!cancelled) setCountries(facets.countries)
      })
      .catch(() => {
        if (!cancelled) setCountries([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    if (form.country === ALL_LOCATION) {
      setCities([])
      return () => {
        cancelled = true
      }
    }

    void fetchAdminDbListingFacets({ country: form.country })
      .then((facets) => {
        if (!cancelled) setCities(facets.cities)
      })
      .catch(() => {
        if (!cancelled) setCities([])
      })

    return () => {
      cancelled = true
    }
  }, [form.country])

  useEffect(() => {
    let cancelled = false
    if (form.country === ALL_LOCATION) {
      setNeighborhoods([])
      return () => {
        cancelled = true
      }
    }

    void fetchAdminDbListingFacets({
      country: form.country,
      city: form.city,
    })
      .then((facets) => {
        if (!cancelled) setNeighborhoods(facets.neighborhoods)
      })
      .catch(() => {
        if (!cancelled) setNeighborhoods([])
      })

    return () => {
      cancelled = true
    }
  }, [form.country, form.city])

  const selectedPlaceKinds = parsePlaceKindsValue(form.placeKinds)

  useEffect(() => {
    setForm(search)
    setOffset(0)
  }, [search])

  const load = useCallback(async () => {
    setLoading(true)
    setErr(null)
    try {
      const data = await fetchAdminDbListings(search, {
        limit: PAGE_SIZE,
        offset,
      })
      setListings(data.listings)
      setTotal(data.total)
      setPortfolioUser(data.portfolioUser)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load listings')
      setListings([])
      setTotal(0)
      setPortfolioUser(null)
    } finally {
      setLoading(false)
    }
  }, [search, offset])

  useEffect(() => {
    void load()
  }, [load])

  const applyFilters = () => {
    void navigate({ search: form, replace: true })
  }

  const clearFilters = () => {
    void navigate({ search: EMPTY_LISTING_SEARCH, replace: true })
  }

  const clearPortfolioFilter = () => {
    void navigate({
      search: { ...search, portfolioUserId: '' },
      replace: true,
    })
  }

  const page = Math.floor(offset / PAGE_SIZE) + 1
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <AdminDbLayout title="Database · Listings">
      {portfolioUser ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent-soft)] bg-[var(--accent-soft)] px-4 py-3 text-sm">
          <p>
            Portfolio listings for{' '}
            <span className="font-semibold">{portfolioUser.name}</span>{' '}
            <span className="text-[var(--ink-soft)]">({portfolioUser.email})</span>
          </p>
          <button
            type="button"
            onClick={clearPortfolioFilter}
            className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5"
          >
            Show all listings
          </button>
        </div>
      ) : null}

      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          <div className="sm:col-span-2 xl:col-span-2">
            <FilterField
              label="Search (title, location, type, Airbnb id…)"
              value={form.q}
              onChange={(q) => patchForm({ q })}
              placeholder="Search everything…"
            />
          </div>
          <FilterSelect
            label="Country"
            value={form.country}
            options={countries}
            onChange={(country) =>
              patchForm({
                country,
                city: ALL_LOCATION,
                neighborhood: ALL_LOCATION,
              })
            }
          />
          <FilterSelect
            label="City"
            value={form.city}
            options={cities}
            disabled={form.country === ALL_LOCATION}
            onChange={(city) =>
              patchForm({ city, neighborhood: ALL_LOCATION })
            }
          />
          <FilterSelect
            label="Neighborhood"
            value={form.neighborhood}
            options={neighborhoods}
            disabled={form.country === ALL_LOCATION}
            onChange={(neighborhood) => patchForm({ neighborhood })}
          />
          <div className="min-w-0">
            <span className="mb-1 block text-xs text-[var(--ink-soft)]">Property type</span>
            <div className="flex flex-wrap gap-3 rounded-lg border border-[var(--line)] px-2.5 py-2">
              {ADMIN_PLACE_KIND_OPTIONS.map((option) => {
                const checked = selectedPlaceKinds.includes(option.id)
                return (
                  <label
                    key={option.id}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        patchForm({
                          placeKinds: togglePlaceKind(
                            form.placeKinds,
                            option.id as AdminPlaceKind,
                          ),
                        })
                      }
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    {option.label}
                  </label>
                )
              })}
            </div>
          </div>
          <FilterField
            label="Airbnb id"
            value={form.airbnbId}
            onChange={(airbnbId) => patchForm({ airbnbId })}
          />
          <AdminDualRangeFilter
            label="Bedrooms"
            minValue={form.bedroomsMin}
            maxValue={form.bedroomsMax}
            boundMin={0}
            boundMax={10}
            step={1}
            onChange={(bedroomsMin, bedroomsMax) => patchForm({ bedroomsMin, bedroomsMax })}
          />
          <AdminDualRangeFilter
            label="Beds"
            minValue={form.bedsMin}
            maxValue={form.bedsMax}
            boundMin={0}
            boundMax={16}
            step={1}
            onChange={(bedsMin, bedsMax) => patchForm({ bedsMin, bedsMax })}
          />
          <AdminDualRangeFilter
            label="Guests"
            minValue={form.maxGuestsMin}
            maxValue={form.maxGuestsMax}
            boundMin={1}
            boundMax={16}
            step={1}
            onChange={(maxGuestsMin, maxGuestsMax) => patchForm({ maxGuestsMin, maxGuestsMax })}
          />
          <AdminDualRangeFilter
            label="Rating"
            minValue={form.ratingMin}
            maxValue={form.ratingMax}
            boundMin={0}
            boundMax={5}
            step={0.1}
            formatValue={(value) => value.toFixed(1)}
            onChange={(ratingMin, ratingMax) => patchForm({ ratingMin, ratingMax })}
          />
          <AdminDualRangeFilter
            label="Bathrooms"
            minValue={form.bathroomsMin}
            maxValue={form.bathroomsMax}
            boundMin={0}
            boundMax={10}
            step={0.5}
            formatValue={(value) => (value % 1 === 0 ? String(value) : value.toFixed(1))}
            onChange={(bathroomsMin, bathroomsMax) =>
              patchForm({ bathroomsMin, bathroomsMax })
            }
          />
          <label className="block min-w-0 text-sm">
            <span className="mb-1 block text-xs text-[var(--ink-soft)]">Active</span>
            <select
              value={form.active}
              onChange={(e) => patchForm({ active: e.target.value })}
              className="w-full rounded-lg border border-[var(--line)] px-2.5 py-1.5"
            >
              <option value="">Any</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={applyFilters}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white"
          >
            Apply filters
          </button>
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-lg border px-4 py-2 text-sm"
          >
            Clear
          </button>
          <p className="self-center text-sm text-[var(--ink-soft)]">
            {loading ? 'Loading…' : `${total} listing${total === 1 ? '' : 's'}`}
          </p>
        </div>
      </div>

      {err ? <p className="mt-4 text-sm text-red-600">{err}</p> : null}

      <div className="mt-4 space-y-3">
        {!loading && listings.length === 0 ? (
          <p className="text-sm text-[var(--ink-soft)]">No listings match these filters.</p>
        ) : null}
        {listings.map((listing) => (
          <article
            key={listing.id}
            className="flex gap-4 rounded-xl border border-[var(--line)] bg-white p-4"
          >
            {listing.imageUrl ? (
              <img
                src={listing.imageUrl}
                alt=""
                className="h-20 w-20 shrink-0 rounded-lg object-cover"
              />
            ) : (
              <div className="h-20 w-20 shrink-0 rounded-lg bg-[var(--surface)]" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-semibold">{listing.title}</h2>
                  <p className="text-sm text-[var(--ink-soft)]">{locationLabel(listing)}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {listing.active ? (
                    <span className="rounded-full bg-green-100 px-2 py-0.5 text-green-800">
                      Active
                    </span>
                  ) : (
                    <span className="rounded-full bg-gray-100 px-2 py-0.5">Inactive</span>
                  )}
                  {listing.discoveredNearby ? (
                    <span className="rounded-full border border-dashed border-[var(--accent)] px-2 py-0.5 text-[var(--accent)]">
                      Nearby
                    </span>
                  ) : null}
                </div>
              </div>
              <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-xs text-[var(--ink-soft)]">Rooms / beds / baths</dt>
                  <dd>
                    {listing.bedrooms ?? '—'} bd · {listing.beds ?? '—'} beds ·{' '}
                    {listing.bathrooms ?? '—'} ba
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ink-soft)]">Guests · rating</dt>
                  <dd>
                    {listing.maxGuests ?? '—'} guests ·{' '}
                    {listing.rating != null ? `★ ${listing.rating.toFixed(1)}` : '—'}
                    {listing.reviewCount != null ? ` (${listing.reviewCount})` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ink-soft)]">Type</dt>
                  <dd>
                    {[listing.propertyType, listing.roomType].filter(Boolean).join(' · ') || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ink-soft)]">Airbnb id</dt>
                  <dd className="font-mono text-xs">{listing.airbnbId ?? '—'}</dd>
                </div>
                {listing.portfolioNickname ? (
                  <div>
                    <dt className="text-xs text-[var(--ink-soft)]">Portfolio nickname</dt>
                    <dd>{listing.portfolioNickname}</dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-xs text-[var(--ink-soft)]">In portfolios</dt>
                  <dd>{listing.portfolioListingCount}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ink-soft)]">Updated</dt>
                  <dd className="text-xs">{formatAdminTimestamp(listing.updatedAt)}</dd>
                </div>
              </dl>
              {listing.url ? (
                <a
                  href={listing.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-sm text-[var(--accent)] underline"
                >
                  Open on Airbnb
                </a>
              ) : null}
            </div>
          </article>
        ))}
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
