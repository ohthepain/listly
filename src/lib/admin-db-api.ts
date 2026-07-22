export type AdminPlaceKind = 'home' | 'room' | 'hotel'

export const ADMIN_PLACE_KIND_OPTIONS: {
  id: AdminPlaceKind
  label: string
}[] = [
  { id: 'home', label: 'Home' },
  { id: 'room', label: 'Room' },
  { id: 'hotel', label: 'Hotel' },
]

export type AdminDbUser = {
  id: string
  name: string
  email: string
  emailVerified: boolean
  image: string | null
  createdAt: string
  updatedAt: string
  portfolioListingCount: number
}

export type AdminDbUsersResponse = {
  users: AdminDbUser[]
  total: number
  limit: number
  offset: number
}

export type AdminDbListing = {
  id: string
  airbnbId: string | null
  title: string
  url: string | null
  latitude: number | null
  longitude: number | null
  city: string | null
  neighborhood: string | null
  country: string | null
  propertyType: string | null
  roomType: string | null
  bedrooms: number | null
  bathrooms: number | null
  beds: number | null
  maxGuests: number | null
  rating: number | null
  reviewCount: number | null
  imageUrl: string | null
  active: boolean
  discoveredNearby: boolean
  createdAt: string
  updatedAt: string
  portfolioListingCount: number
  portfolioNickname: string | null
}

export type AdminDbListingsResponse = {
  listings: AdminDbListing[]
  total: number
  limit: number
  offset: number
  portfolioUser: { id: string; name: string; email: string } | null
}

export type AdminDbListingFacets = {
  countries: string[]
  cities: string[]
  neighborhoods: string[]
}

export type AdminDbListingSearch = {
  q: string
  city: string
  neighborhood: string
  country: string
  placeKinds: string
  airbnbId: string
  bedroomsMin: string
  bedroomsMax: string
  bedsMin: string
  bedsMax: string
  bathroomsMin: string
  bathroomsMax: string
  maxGuestsMin: string
  maxGuestsMax: string
  ratingMin: string
  ratingMax: string
  active: string
  portfolioUserId: string
}

export const ALL_LOCATION = 'all'

export const EMPTY_LISTING_SEARCH: AdminDbListingSearch = {
  q: '',
  city: ALL_LOCATION,
  neighborhood: ALL_LOCATION,
  country: ALL_LOCATION,
  placeKinds: '',
  airbnbId: '',
  bedroomsMin: '',
  bedroomsMax: '',
  bedsMin: '',
  bedsMax: '',
  bathroomsMin: '',
  bathroomsMax: '',
  maxGuestsMin: '',
  maxGuestsMax: '',
  ratingMin: '',
  ratingMax: '',
  active: '',
  portfolioUserId: '',
}

function shouldIncludeSearchParam(key: string, value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (
    (key === 'country' || key === 'city' || key === 'neighborhood') &&
    trimmed === ALL_LOCATION
  ) {
    return false
  }
  return true
}

export function listingSearchToQuery(
  search: AdminDbListingSearch,
  pagination?: { limit?: number; offset?: number },
): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(search)) {
    if (shouldIncludeSearchParam(key, value)) {
      params.set(key, value.trim())
    }
  }
  if (pagination?.limit != null) params.set('limit', String(pagination.limit))
  if (pagination?.offset != null) params.set('offset', String(pagination.offset))
  return params.toString()
}

export function parsePlaceKindsValue(raw: string): AdminPlaceKind[] {
  if (!raw.trim()) return []
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((part): part is AdminPlaceKind =>
      part === 'home' || part === 'room' || part === 'hotel',
    )
}

export function togglePlaceKind(current: string, kind: AdminPlaceKind): string {
  const selected = new Set(parsePlaceKindsValue(current))
  if (selected.has(kind)) selected.delete(kind)
  else selected.add(kind)
  return [...selected].join(',')
}

export async function fetchAdminDbUsers(args: {
  q?: string
  limit?: number
  offset?: number
}): Promise<AdminDbUsersResponse> {
  const params = new URLSearchParams()
  if (args.q?.trim()) params.set('q', args.q.trim())
  if (args.limit != null) params.set('limit', String(args.limit))
  if (args.offset != null) params.set('offset', String(args.offset))
  const r = await fetch(`/api/admin/db/users?${params}`)
  if (!r.ok) throw new Error(await r.text())
  return (await r.json()) as AdminDbUsersResponse
}

export async function fetchAdminDbListingFacets(args: {
  country?: string
  city?: string
}): Promise<AdminDbListingFacets> {
  const params = new URLSearchParams()
  if (args.country && args.country !== ALL_LOCATION) {
    params.set('country', args.country)
  }
  if (args.city && args.city !== ALL_LOCATION) {
    params.set('city', args.city)
  }
  const r = await fetch(`/api/admin/db/listings/facets?${params}`)
  if (!r.ok) throw new Error(await r.text())
  return (await r.json()) as AdminDbListingFacets
}

export async function fetchAdminDbListings(
  search: AdminDbListingSearch,
  pagination?: { limit?: number; offset?: number },
): Promise<AdminDbListingsResponse> {
  const q = listingSearchToQuery(search, pagination)
  const r = await fetch(`/api/admin/db/listings?${q}`)
  if (!r.ok) throw new Error(await r.text())
  return (await r.json()) as AdminDbListingsResponse
}

export function parseListingSearch(
  raw: Record<string, unknown>,
): AdminDbListingSearch {
  const str = (key: keyof AdminDbListingSearch, fallback = '') =>
    typeof raw[key] === 'string' ? raw[key] : fallback

  return {
    q: str('q'),
    city: str('city', ALL_LOCATION) || ALL_LOCATION,
    neighborhood: str('neighborhood', ALL_LOCATION) || ALL_LOCATION,
    country: str('country', ALL_LOCATION) || ALL_LOCATION,
    placeKinds: str('placeKinds'),
    airbnbId: str('airbnbId'),
    bedroomsMin: str('bedroomsMin'),
    bedroomsMax: str('bedroomsMax'),
    bedsMin: str('bedsMin'),
    bedsMax: str('bedsMax'),
    bathroomsMin: str('bathroomsMin'),
    bathroomsMax: str('bathroomsMax'),
    maxGuestsMin: str('maxGuestsMin'),
    maxGuestsMax: str('maxGuestsMax'),
    ratingMin: str('ratingMin'),
    ratingMax: str('ratingMax'),
    active: str('active'),
    portfolioUserId: str('portfolioUserId'),
  }
}
