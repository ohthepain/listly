import type {
  CompStatus,
  ListingCompStatuses,
  ListingDetail,
  ListingSummary,
  PortfolioListingItem,
  ScrapeStatus,
  Timeline,
} from '../types/api'

export type MapBounds = {
  north: number
  south: number
  east: number
  west: number
}

export async function fetchListingsInBounds(
  bounds: MapBounds,
): Promise<ListingSummary[]> {
  const q = new URLSearchParams({
    north: String(bounds.north),
    south: String(bounds.south),
    east: String(bounds.east),
    west: String(bounds.west),
  })
  const r = await fetch(`/api/listings/in-bounds?${q}`, {
    credentials: 'include',
  })
  if (!r.ok) throw new Error(await r.text())
  const data = (await r.json()) as { listings: ListingSummary[] }
  return data.listings
}

export async function fetchListingTimeline(
  listingId: string,
  startDate: string,
): Promise<Timeline> {
  const q = new URLSearchParams({ startDate })
  const r = await fetch(`/api/listing/${listingId}/timeline?${q}`)
  if (!r.ok) throw new Error(await r.text())
  const data = (await r.json()) as { timeline: Timeline }
  return data.timeline
}

export async function fetchScrapeStatus(): Promise<ScrapeStatus> {
  const r = await fetch('/api/admin/scrape/status')
  if (!r.ok) throw new Error(await r.text())
  return (await r.json()) as ScrapeStatus
}

export async function fetchListingDetail(listingId: string): Promise<ListingDetail> {
  const r = await fetch(`/api/listing/${listingId}`)
  if (!r.ok) throw new Error(await r.text())
  const data = (await r.json()) as { listing: ListingDetail }
  return data.listing
}

export async function enqueueListingScrape(listingId: string): Promise<void> {
  const r = await fetch(`/api/listing/${listingId}/scrape`, { method: 'POST' })
  if (!r.ok) throw new Error(await r.text())
}

export async function enqueueDiscoverNearby(
  listingId: string,
  radiusKm?: number,
): Promise<{ jobId: string }> {
  const r = await fetch(`/api/listing/${listingId}/discover-nearby`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(radiusKm != null ? { radiusKm } : {}),
  })
  if (!r.ok) throw new Error(await r.text())
  return (await r.json()) as { jobId: string }
}

async function apiFetch(input: string, init?: RequestInit) {
  const r = await fetch(input, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })
  if (!r.ok) throw new Error(await r.text())
  return r
}

export async function fetchPortfolio(): Promise<PortfolioListingItem[]> {
  const r = await apiFetch('/api/portfolio')
  const data = (await r.json()) as { portfolio: PortfolioListingItem[] }
  return data.portfolio
}

export async function fetchPortfolioCompListings(
  portfolioListingId: string,
): Promise<ListingSummary[]> {
  const r = await apiFetch(`/api/portfolio/${portfolioListingId}/comps`)
  const data = (await r.json()) as { listings: ListingSummary[] }
  return data.listings
}

export async function addPortfolioListing(args: {
  url: string
  nickname?: string
}): Promise<PortfolioListingItem> {
  const r = await apiFetch('/api/portfolio', {
    method: 'POST',
    body: JSON.stringify(args),
  })
  const data = (await r.json()) as { item: PortfolioListingItem }
  return data.item
}

export async function removePortfolioListing(id: string): Promise<void> {
  await apiFetch(`/api/portfolio/${id}`, { method: 'DELETE' })
}

export async function fetchListingCompStatuses(
  listingId: string,
): Promise<ListingCompStatuses> {
  const r = await apiFetch(`/api/listing/${listingId}/comp-status`)
  const data = (await r.json()) as { statuses: ListingCompStatuses }
  return data.statuses
}

export async function setListingCompStatus(args: {
  listingId: string
  portfolioListingId: string
  status: CompStatus
}): Promise<ListingCompStatuses> {
  const r = await apiFetch(`/api/listing/${args.listingId}/comp-status`, {
    method: 'PUT',
    body: JSON.stringify({
      portfolioListingId: args.portfolioListingId,
      status: args.status,
    }),
  })
  const data = (await r.json()) as { statuses: ListingCompStatuses }
  return data.statuses
}

export function boundsContainsPoint(
  bounds: MapBounds,
  latitude: number,
  longitude: number,
  padding = 0.001,
): boolean {
  return (
    latitude >= bounds.south - padding &&
    latitude <= bounds.north + padding &&
    longitude >= bounds.west - padding &&
    longitude <= bounds.east + padding
  )
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}
