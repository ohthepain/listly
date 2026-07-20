import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import { ListingGrid } from "../../components/ListingGrid";
import { ListingMap } from "../../components/ListingMap";
import { MapFilters } from "../../components/MapFilters";
import { PortfolioSidebar } from "../../components/PortfolioSidebar";
import { ProfileMenu } from "../../components/ProfileMenu";
import { ScrapeStatusBadge } from "../../components/ScrapeStatusBadge";
import { fetchListingsInBounds } from "../../lib/api";
import { useListingsStore } from "../../stores/listings";
import { useMapViewportStore } from "../../stores/map-viewport";
import type { ListingSummary } from "../../types/api";

export const Route = createFileRoute("/_main/")({
  component: HomePage,
});

function HomePage() {
  const bounds = useMapViewportStore((s) => s.bounds);
  const setListings = useListingsStore((s) => s.setListings);
  const setSelectedId = useListingsStore((s) => s.setSelectedId);
  const setLoading = useListingsStore((s) => s.setLoading);
  const setError = useListingsStore((s) => s.setError);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    if (!bounds) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchListingsInBounds(bounds)
      .then((listings) => {
        if (!cancelled) setListings(listings);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load listings");
          setListings([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bounds, setListings, setLoading, setError]);

  const handleMarkerClick = useCallback(
    (listing: ListingSummary) => {
      setSelectedId(listing.id);
      const row = rowRefs.current.get(listing.id);
      row?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    },
    [setSelectedId],
  );

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-[var(--line)] px-4 py-3">
        <img
          src="/logos/listly_logo.png"
          alt="Listly"
          className="h-8 w-auto object-contain"
        />
        <div className="flex shrink-0 items-center gap-3">
          <ScrapeStatusBadge />
          <ProfileMenu />
        </div>
      </header>

      <div className="flex min-h-0 flex-[3] border-b border-[var(--line)]">
        <PortfolioSidebar />
        <div className="app-map-panel relative min-w-0 flex-1">
          <ListingMap onMarkerClick={handleMarkerClick} />
          <MapFilters />
        </div>
      </div>

      <div className="app-list-panel min-h-0 flex-[2]">
        <ListingGrid rowRefs={rowRefs} />
      </div>
    </div>
  );
}
