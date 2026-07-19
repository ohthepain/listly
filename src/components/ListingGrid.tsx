import { useEffect, useState, type MutableRefObject } from "react";
import type { ListingSummary, Timeline } from "../types/api";
import { fetchListingTimeline, haversineKm } from "../lib/api";
import { useMapViewportStore } from "../stores/map-viewport";
import { useListingsStore } from "../stores/listings";
import { countActiveFilters } from "../lib/listing-filters";
import { useFilteredListings } from "../stores/listing-filters";
import { useListingFiltersStore } from "../stores/listing-filters";
import { usePortfolioStore } from "../stores/portfolio";
import { BlockDetailPanel, DateBlockCell } from "./DateBlockCell";
import { currentBlocksFromTimeline } from "../lib/timeline";

type ListingRowProps = {
  listing: ListingSummary;
  rowRef?: (el: HTMLDivElement | null) => void;
};

export function ListingRow({ listing, rowRef }: ListingRowProps) {
  const center = useMapViewportStore((s) => s.center);
  const selectedId = useListingsStore((s) => s.selectedId);
  const setSelectedId = useListingsStore((s) => s.setSelectedId);
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const startDate = new Date().toISOString().slice(0, 10);
    fetchListingTimeline(listing.id, startDate)
      .then((t) => {
        if (!cancelled) setTimeline(t);
      })
      .catch(() => {
        if (!cancelled) setTimeline(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [listing.id]);

  const blocks = timeline ? currentBlocksFromTimeline(timeline) : [];
  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) ?? null;

  const distanceKm =
    listing.latitude != null && listing.longitude != null
      ? haversineKm(center[1], center[0], listing.latitude, listing.longitude)
      : null;

  return (
    <>
      <div
        ref={rowRef}
        className={`grid grid-cols-[220px_1fr] gap-3 border-b border-[var(--line)] px-4 py-3 ${selectedId === listing.id ? "bg-[var(--accent-soft)]" : "bg-white"}`}
      >
        <button type="button" className="flex items-center gap-3 text-left" onClick={() => setSelectedId(listing.id)}>
          <img
            src={listing.imageUrl ?? "https://picsum.photos/seed/fallback/80/80"}
            alt=""
            className="h-16 w-16 rounded-lg object-cover"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="truncate font-semibold">{listing.title}</div>
              {listing.inPortfolio ? (
                <span className="shrink-0 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                  Portfolio
                </span>
              ) : listing.discoveredNearby ? (
                <span className="shrink-0 rounded-full border border-dashed border-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                  Nearby
                </span>
              ) : null}
            </div>
            <div className="text-sm text-[var(--ink-soft)]">
              {listing.rating != null ? `★ ${listing.rating.toFixed(1)}` : "—"}
              {listing.reviewCount != null ? ` (${listing.reviewCount})` : ""}
            </div>
            {distanceKm != null && (
              <div className="text-xs text-[var(--ink-soft)]">
                {distanceKm < 1 ? `${Math.round(distanceKm * 1000)} m away` : `${distanceKm.toFixed(1)} km away`}
              </div>
            )}
          </div>
        </button>

        <div className="scroll-row flex gap-2 overflow-x-auto pb-1">
          {loading && <div className="flex items-center text-sm text-[var(--ink-soft)]">Loading calendar…</div>}
          {!loading &&
            blocks.map((block) => (
              <DateBlockCell
                key={block.id}
                block={block}
                selected={selectedBlockId === block.id}
                onSelect={() => setSelectedBlockId(block.id)}
              />
            ))}
        </div>
      </div>

      {selectedBlock && timeline && (
        <BlockDetailPanel block={selectedBlock} events={timeline.events} onClose={() => setSelectedBlockId(null)} />
      )}
    </>
  );
}

type ListingGridProps = {
  rowRefs: MutableRefObject<Map<string, HTMLDivElement>>;
};

export function ListingGrid({ rowRefs }: ListingGridProps) {
  const allListings = useListingsStore((s) => s.listings);
  const listings = useFilteredListings();
  const filters = useListingFiltersStore((s) => s.filters);
  const selectedPortfolioId = usePortfolioStore((s) => s.selectedPortfolioId);
  const portfolioItems = usePortfolioStore((s) => s.items);
  const activeFilterCount = countActiveFilters(filters);
  const loading = useListingsStore((s) => s.loading);
  const error = useListingsStore((s) => s.error);

  const selectedPortfolio = portfolioItems.find(
    (item) => item.id === selectedPortfolioId,
  );
  const portfolioFocusLabel = selectedPortfolio
    ? (selectedPortfolio.nickname ?? selectedPortfolio.listing.title)
    : null;

  const countLabel =
    activeFilterCount > 0
      ? `${listings.length} of ${allListings.length}`
      : `${listings.length}`;

  const emptyMessage = (() => {
    if (selectedPortfolioId) {
      return activeFilterCount > 0
        ? "No comps match your filters for this property."
        : "No comps marked yet for this property. Mark listings as comps from the map popup.";
    }
    if (activeFilterCount > 0 && allListings.length > 0) {
      return "No listings match your filters. Try adjusting or clearing filters.";
    }
    return "Pan or zoom the map to load listings in the current viewport.";
  })();

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-2">
        <h2 className="text-sm font-semibold">
          {portfolioFocusLabel
            ? `Comps for ${portfolioFocusLabel}`
            : "Listings in view"}{" "}
          {listings.length > 0 || activeFilterCount > 0 || selectedPortfolioId
            ? `(${countLabel})`
            : ""}
        </h2>
        {loading && <span className="text-xs text-[var(--ink-soft)]">Updating…</span>}
      </div>
      {error && <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {listings.length === 0 && !loading ? (
          <div className="p-6 text-sm text-[var(--ink-soft)]">{emptyMessage}</div>
        ) : (
          listings.map((listing) => (
            <ListingRow
              key={listing.id}
              listing={listing}
              rowRef={(el) => {
                if (el) rowRefs.current.set(listing.id, el);
                else rowRefs.current.delete(listing.id);
              }}
            />
          ))
        )}
      </div>
    </div>
  );
}
