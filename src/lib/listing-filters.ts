import type { ListingSummary } from '../types/api'

export const PLACE_TYPE_OPTIONS = [
  {
    id: 'entire',
    label: 'Entire home',
    matches: (roomType: string) => /entire/i.test(roomType),
  },
  {
    id: 'private',
    label: 'Private room',
    matches: (roomType: string) => /private/i.test(roomType),
  },
  {
    id: 'shared',
    label: 'Shared room',
    matches: (roomType: string) => /shared/i.test(roomType),
  },
] as const

export type PlaceTypeId = (typeof PLACE_TYPE_OPTIONS)[number]['id']

export type ListingFilters = {
  placeTypes: PlaceTypeId[]
  priceMin: number | null
  priceMax: number | null
  bedroomsMin: number | null
  bedroomsMax: number | null
  bedsMin: number | null
  bedsMax: number | null
  bathroomsMin: number | null
  bathroomsMax: number | null
}

export const PRICE_FILTER_MIN = 0
export const PRICE_FILTER_MAX = 1000
export const PRICE_FILTER_STEP = 10

export const DEFAULT_LISTING_FILTERS: ListingFilters = {
  placeTypes: [],
  priceMin: null,
  priceMax: null,
  bedroomsMin: 1,
  bedroomsMax: null,
  bedsMin: 1,
  bedsMax: null,
  bathroomsMin: 1,
  bathroomsMax: null,
}

export function listingDisplayPrice(listing: ListingSummary): number | null {
  if (listing.availableTonight === true && listing.priceTonight != null) {
    return listing.priceTonight
  }
  return listing.nextAvailablePrice
}

function inNumericRange(
  value: number | null | undefined,
  min: number | null,
  max: number | null,
): boolean {
  if (value == null) return min == null && max == null
  if (min != null && value < min) return false
  if (max != null && value > max) return false
  return true
}

export function applyListingFilters(
  listings: ListingSummary[],
  filters: ListingFilters = DEFAULT_LISTING_FILTERS,
): ListingSummary[] {
  const placeMatchers =
    filters.placeTypes.length === 0
      ? null
      : PLACE_TYPE_OPTIONS.filter((option) =>
          filters.placeTypes.includes(option.id),
        )

  return listings.filter((listing) => {
    if (placeMatchers) {
      const roomType = listing.roomType?.trim() ?? ''
      if (!roomType || !placeMatchers.some((option) => option.matches(roomType))) {
        return false
      }
    }

    const price = listingDisplayPrice(listing)
    if (filters.priceMin != null || filters.priceMax != null) {
      if (price == null) return false
      if (filters.priceMin != null && price < filters.priceMin) return false
      if (filters.priceMax != null && price > filters.priceMax) return false
    }

    if (
      !inNumericRange(listing.bedrooms, filters.bedroomsMin, filters.bedroomsMax)
    ) {
      return false
    }
    if (!inNumericRange(listing.beds, filters.bedsMin, filters.bedsMax)) {
      return false
    }
    if (
      !inNumericRange(listing.bathrooms, filters.bathroomsMin, filters.bathroomsMax)
    ) {
      return false
    }

    return true
  })
}

function hasNonDefaultMin(
  value: number | null,
  defaultValue: number | null,
): boolean {
  return value != null && value !== defaultValue
}

export function countActiveFilters(filters: ListingFilters): number {
  let count = 0
  if (filters.placeTypes.length > 0) count += 1
  if (filters.priceMin != null || filters.priceMax != null) count += 1
  if (
    hasNonDefaultMin(filters.bedroomsMin, DEFAULT_LISTING_FILTERS.bedroomsMin) ||
    filters.bedroomsMax != null
  ) {
    count += 1
  }
  if (
    hasNonDefaultMin(filters.bedsMin, DEFAULT_LISTING_FILTERS.bedsMin) ||
    filters.bedsMax != null
  ) {
    count += 1
  }
  if (
    hasNonDefaultMin(filters.bathroomsMin, DEFAULT_LISTING_FILTERS.bathroomsMin) ||
    filters.bathroomsMax != null
  ) {
    count += 1
  }
  return count
}

export function mergeListingsById(
  ...groups: ListingSummary[][]
): ListingSummary[] {
  const byId = new Map<string, ListingSummary>()
  for (const group of groups) {
    for (const listing of group) {
      byId.set(listing.id, listing)
    }
  }
  return [...byId.values()]
}

export function applyPortfolioFocusFilter(
  listings: ListingSummary[],
  focusedListingIds: Set<string> | null,
): ListingSummary[] {
  if (!focusedListingIds) return listings
  return listings.filter((listing) => focusedListingIds.has(listing.id))
}

export function formatPriceFilterLabel(
  min: number | null,
  max: number | null,
): string {
  if (min == null && max == null) return 'Any price'

  const lo = min ?? PRICE_FILTER_MIN
  const hi = max ?? PRICE_FILTER_MAX

  if (max == null || hi >= PRICE_FILTER_MAX) {
    return min != null && min > PRICE_FILTER_MIN ? `$${lo}+` : 'Any price'
  }
  if (min == null || min <= PRICE_FILTER_MIN) {
    return `Up to $${hi}`
  }
  return `$${lo} – $${hi}`
}
