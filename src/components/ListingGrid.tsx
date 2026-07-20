import { useEffect, useMemo, useState, type MutableRefObject } from "react";
import type { ListingSummary, Timeline } from "../types/api";
import { fetchListingTimeline } from "../lib/api";
import {
  buildCalendarHeaderDays,
  buildCalendarSegments,
  buildCalendarNights,
  calendarRangeStart,
  calendarTrackWidthPx,
  CALENDAR_DAY_COUNT,
} from "../lib/calendar-view";
import { useListingsStore } from "../stores/listings";
import { countActiveFilters } from "../lib/listing-filters";
import { useFilteredListings } from "../stores/listing-filters";
import { useListingFiltersStore } from "../stores/listing-filters";
import { usePortfolioStore } from "../stores/portfolio";
import {
  BlockDetailPanel,
  CalendarBlockSegment,
  CalendarGapSegment,
} from "./DateBlockCell";
import { currentBlocksFromTimeline } from "../lib/timeline";

const CALENDAR_START = calendarRangeStart()
const CALENDAR_HEADER_DAYS = buildCalendarHeaderDays(
  CALENDAR_START,
  CALENDAR_DAY_COUNT,
)
const CALENDAR_TRACK_WIDTH = calendarTrackWidthPx(CALENDAR_DAY_COUNT)

type ListingCalendarRowProps = {
  listing: ListingSummary;
  rowRef?: (el: HTMLDivElement | null) => void;
};

function ListingCalendarRow({ listing, rowRef }: ListingCalendarRowProps) {
  const selectedId = useListingsStore((s) => s.selectedId);
  const setSelectedId = useListingsStore((s) => s.setSelectedId);
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const startDate = CALENDAR_START.toISOString().slice(0, 10);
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
  const segments = useMemo(() => {
    const nights = buildCalendarNights(blocks, CALENDAR_START, CALENDAR_DAY_COUNT);
    return buildCalendarSegments(nights);
  }, [blocks]);

  const selectedBlock =
    blocks.find((block) => block.id === selectedBlockId) ?? null;

  return (
    <>
      <div
        ref={rowRef}
        className={`listing-calendar-row ${selectedId === listing.id ? "selected" : ""}`}
      >
        <button
          type="button"
          className="listing-calendar-label"
          onClick={() => setSelectedId(listing.id)}
        >
          <img
            src={listing.imageUrl ?? "https://picsum.photos/seed/fallback/80/80"}
            alt=""
            className="listing-calendar-thumb"
          />
          <div className="listing-calendar-label-text">
            <div className="listing-calendar-title">{listing.title}</div>
            <div className="listing-calendar-meta">
              {listing.rating != null ? `★ ${listing.rating.toFixed(1)}` : "—"}
              {listing.reviewCount != null ? ` (${listing.reviewCount})` : ""}
            </div>
          </div>
        </button>

        <div
          className="listing-calendar-track"
          style={{ width: CALENDAR_TRACK_WIDTH }}
        >
          {loading ? (
            <div className="listing-calendar-loading">Loading…</div>
          ) : (
            segments.map((segment) =>
              segment.kind === "block" ? (
                <CalendarBlockSegment
                  key={segment.key}
                  segment={segment}
                  selected={selectedBlockId === segment.block.id}
                  onSelect={() => setSelectedBlockId(segment.block.id)}
                />
              ) : (
                <CalendarGapSegment key={segment.key} segment={segment} />
              ),
            )
          )}
        </div>
      </div>

      {selectedBlock && timeline ? (
        <BlockDetailPanel
          block={selectedBlock}
          events={timeline.events}
          onClose={() => setSelectedBlockId(null)}
        />
      ) : null}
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
    <div className="listing-calendar flex h-full flex-col bg-white">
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
      {error ? (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="listing-calendar-scroll min-h-0 flex-1 overflow-auto">
        {listings.length === 0 && !loading ? (
          <div className="p-6 text-sm text-[var(--ink-soft)]">{emptyMessage}</div>
        ) : (
          <div className="listing-calendar-sheet">
            <div className="listing-calendar-header-row">
              <div className="listing-calendar-corner" aria-hidden="true" />
              <div
                className="listing-calendar-header-track"
                style={{ width: CALENDAR_TRACK_WIDTH }}
              >
                {CALENDAR_HEADER_DAYS.map((day) => (
                  <div
                    key={day.date}
                    className={`listing-calendar-header-day ${day.isToday ? "today" : ""}`}
                  >
                    {day.monthLabel ? (
                      <span className="listing-calendar-header-month">{day.monthLabel}</span>
                    ) : (
                      <span className="listing-calendar-header-month placeholder" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <span className="listing-calendar-header-date">{day.dayLabel}</span>
                  </div>
                ))}
              </div>
            </div>

            {listings.map((listing) => (
              <ListingCalendarRow
                key={listing.id}
                listing={listing}
                rowRef={(el) => {
                  if (el) rowRefs.current.set(listing.id, el);
                  else rowRefs.current.delete(listing.id);
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
