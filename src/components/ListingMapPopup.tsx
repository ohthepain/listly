import { Check, ExternalLink, RotateCw, X } from "lucide-react";
import type { CompStatus, ListingSummary, PortfolioListingItem } from "../types/api";
import { formatListingPopupPrice, formatListingRoomStats } from "../lib/listing-price";

type ListingMapPopupProps = {
  listing: ListingSummary;
  portfolioItems: PortfolioListingItem[];
  compStatuses: Record<string, CompStatus>;
  compStatusLoading: boolean;
  compStatusError: string | null;
  onCompStatusChange: (portfolioListingId: string, status: CompStatus) => void;
  rescrapeState: "idle" | "loading" | "queued" | "error";
  rescrapeError: string | null;
  onRescrape: () => void;
};

function nextCompStatus(current: CompStatus): CompStatus {
  if (current === "unknown") return "comp";
  if (current === "comp") return "not_comp";
  return "unknown";
}

export function ListingMapPopup({
  listing,
  portfolioItems,
  compStatuses,
  compStatusLoading,
  compStatusError,
  onCompStatusChange,
  rescrapeState,
  rescrapeError,
  onRescrape,
}: ListingMapPopupProps) {
  const { price, nightLabel, availableDate } = formatListingPopupPrice(listing);
  const roomStats = formatListingRoomStats(listing);
  const airbnbUrl = listing.airbnbId
    ? `https://www.airbnb.com/rooms/${listing.airbnbId}`
    : null;
  const rescrapeLabel =
    rescrapeState === "loading" ? "Queuing…" : rescrapeState === "queued" ? "Scrape queued" : "Refresh";
  const actionablePortfolioItems = portfolioItems.filter((item) => item.listing.id !== listing.id);
  const showActions = listing.airbnbId || actionablePortfolioItems.length > 0;
  const showMeta = roomStats || rescrapeError || compStatusError || showActions;

  return (
    <div className="listing-popup-content">
      <div className="listing-popup-body">
        {listing.imageUrl ? (
          <img src={listing.imageUrl} alt="" className="listing-popup-thumb" loading="lazy" />
        ) : (
          <div className="listing-popup-thumb listing-popup-thumb--empty" />
        )}

        <div className="listing-popup-details">
          <div className="listing-popup-title">{listing.title}</div>
          <div className="listing-popup-price">
            <span>{price}</span>
            {nightLabel ? <span className="listing-popup-price-suffix">{nightLabel}</span> : null}
          </div>
          {availableDate ? (
            <div className="listing-popup-availability">
              <span className="listing-popup-availability-label">avail</span>
              <span>{availableDate}</span>
            </div>
          ) : null}
        </div>
      </div>

      {showMeta ? (
        <div className="listing-popup-meta">
          {roomStats ? <div className="listing-popup-stats">{roomStats}</div> : null}
          {rescrapeError ? <p className="listing-popup-error">{rescrapeError}</p> : null}
          {compStatusError ? <p className="listing-popup-error">{compStatusError}</p> : null}

          {showActions ? (
            <div className="listing-popup-actions">
              {airbnbUrl ? (
                <a
                  href={airbnbUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="listing-popup-action listing-popup-airbnb"
                  title="View on Airbnb"
                  aria-label="View on Airbnb"
                >
                  <ExternalLink className="listing-popup-airbnb-icon" aria-hidden="true" />
                </a>
              ) : null}

              {listing.airbnbId ? (
                <button
                  type="button"
                  className="listing-popup-action listing-popup-rescrape"
                  disabled={rescrapeState === "loading" || rescrapeState === "queued"}
                  onClick={onRescrape}
                  title={rescrapeLabel}
                  aria-label={rescrapeLabel}
                >
                  <RotateCw
                    className={`listing-popup-rescrape-icon${rescrapeState === "loading" || rescrapeState === "queued" ? " listing-popup-rescrape-icon--spin" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              ) : null}

              {actionablePortfolioItems.map((item) => {
                const status = compStatuses[item.id] ?? "unknown";
                const label = item.nickname ?? item.listing.title;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`listing-popup-action listing-popup-comp${status === "comp" ? " listing-popup-comp--yes" : ""}${status === "not_comp" ? " listing-popup-comp--no" : ""}`}
                    disabled={compStatusLoading}
                    onClick={() => onCompStatusChange(item.id, nextCompStatus(status))}
                    title={`${label}: ${status === "comp" ? "comp" : status === "not_comp" ? "not a comp" : "unknown comp status"}`}
                    aria-label={`${label}, ${status === "comp" ? "marked as comp" : status === "not_comp" ? "marked as not a comp" : "comp status unknown"}`}
                  >
                    <img
                      src={item.listing.imageUrl ?? "https://picsum.photos/seed/fallback/64/64"}
                      alt=""
                      className="listing-popup-comp-image"
                    />
                    {status === "comp" ? (
                      <span className="listing-popup-comp-badge listing-popup-comp-badge--yes" aria-hidden="true">
                        <Check className="listing-popup-comp-badge-icon" />
                      </span>
                    ) : null}
                    {status === "not_comp" ? (
                      <span className="listing-popup-comp-badge listing-popup-comp-badge--no" aria-hidden="true">
                        <X className="listing-popup-comp-badge-icon" />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
