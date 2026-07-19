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
  if (listing.availableTonight === true) {
    const price =
      listing.priceTonight != null ? `$${listing.priceTonight}` : '—'
    return { price, suffix: ' / night tonight' }
  }

  if (listing.nextAvailablePrice != null) {
    const price = `$${listing.nextAvailablePrice}`
    const suffix = listing.nextAvailableDate
      ? ` / ${formatShortNightDate(listing.nextAvailableDate)}`
      : ' / next available night'
    return { price, suffix }
  }

  return { price: '—', suffix: '' }
}

function formatShortNightDate(dateOnly: string): string {
  const date = new Date(`${dateOnly}T12:00:00.000Z`)
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}
