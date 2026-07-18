import type { ListingSummary } from '../types/api'

type ListingMapPopupProps = {
  listing: ListingSummary
  rescrapeState: 'idle' | 'loading' | 'queued' | 'error'
  rescrapeError: string | null
  onRescrape: () => void
}

function formatPrice(listing: ListingSummary): string {
  if (listing.availableTonight === false) return 'N/A'
  if (listing.priceTonight != null) return `$${listing.priceTonight}`
  return '—'
}

export function ListingMapPopup({
  listing,
  rescrapeState,
  rescrapeError,
  onRescrape,
}: ListingMapPopupProps) {
  const location = listing.neighborhood ?? listing.city ?? ''
  const price = formatPrice(listing)
  const rescrapeLabel =
    rescrapeState === 'loading'
      ? 'Queuing…'
      : rescrapeState === 'queued'
        ? 'Scrape queued'
        : 'Re-scrape'

  return (
    <div className="listing-popup-body">
      {listing.imageUrl ? (
        <img
          src={listing.imageUrl}
          alt=""
          className="listing-popup-thumb"
          loading="lazy"
        />
      ) : (
        <div className="listing-popup-thumb listing-popup-thumb--empty" />
      )}

      <div className="listing-popup-details">
        <div className="listing-popup-title">{listing.title}</div>
        {location ? (
          <div className="listing-popup-location">{location}</div>
        ) : null}
        <div className="listing-popup-price">
          <span>{price}</span>
          <span className="listing-popup-price-suffix"> / night</span>
        </div>

        {listing.airbnbId ? (
          <button
            type="button"
            className="listing-popup-rescrape"
            disabled={rescrapeState === 'loading' || rescrapeState === 'queued'}
            onClick={onRescrape}
          >
            {rescrapeLabel}
          </button>
        ) : null}

        {rescrapeError ? (
          <p className="listing-popup-error">{rescrapeError}</p>
        ) : null}
      </div>
    </div>
  )
}
