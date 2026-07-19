import type { ListingSummary } from '../types/api'

export function formatMarkerPrice(listing: ListingSummary): string {
  if (listing.availableTonight === true) {
    return listing.priceTonight != null ? `$${listing.priceTonight}` : '—'
  }
  if (listing.nextAvailablePrice != null) {
    return `$${listing.nextAvailablePrice}`
  }
  return '—'
}

export function formatListingNightPrice(listing: ListingSummary): {
  price: string
  suffix: string
} {
  const popup = formatListingPopupPrice(listing)
  const availabilitySuffix = popup.availableDate
    ? ` · avail ${popup.availableDate}`
    : listing.nextAvailablePrice != null
      ? ' · avail next date'
      : ''
  return {
    price: popup.price,
    suffix: popup.nightLabel ? ` ${popup.nightLabel}${availabilitySuffix}` : '',
  }
}

export function formatListingPopupPrice(listing: ListingSummary): {
  price: string
  nightLabel: string
  availableDate: string | null
} {
  if (listing.availableTonight === true) {
    return {
      price:
        listing.priceTonight != null ? `$${listing.priceTonight}` : '—',
      nightLabel: '/ night tonight',
      availableDate: null,
    }
  }

  if (listing.nextAvailablePrice != null) {
    return {
      price: `$${listing.nextAvailablePrice}`,
      nightLabel: '/ night',
      availableDate: listing.nextAvailableDate
        ? formatShortNightDate(listing.nextAvailableDate)
        : null,
    }
  }

  return { price: '—', nightLabel: '', availableDate: null }
}

export function formatListingRoomStats(listing: ListingSummary): string | null {
  const parts: string[] = []
  if (listing.bedrooms != null) {
    parts.push(`${listing.bedrooms} ${listing.bedrooms === 1 ? 'bedroom' : 'bedrooms'}`)
  }
  if (listing.beds != null) {
    parts.push(`${listing.beds} ${listing.beds === 1 ? 'bed' : 'beds'}`)
  }
  if (listing.bathrooms != null) {
    parts.push(`${listing.bathrooms} ${listing.bathrooms === 1 ? 'bath' : 'baths'}`)
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

function formatShortNightDate(dateOnly: string): string {
  const date = new Date(`${dateOnly}T12:00:00.000Z`)
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}
