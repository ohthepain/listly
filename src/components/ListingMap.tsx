import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { ListingSummary } from '../types/api'
import {
  enqueueListingScrape,
  fetchListingCompStatuses,
  fetchListingDetail,
  setListingCompStatus,
} from '../lib/api'
import { useListingsStore } from '../stores/listings'
import { useFilteredListings } from '../stores/listing-filters'
import { useMapViewportStore } from '../stores/map-viewport'
import { usePortfolioStore } from '../stores/portfolio'
import { appMapStyle } from '../lib/tiles'
import { formatMarkerPrice } from '../lib/listing-price'
import { ListingMapPopup } from './ListingMapPopup'
import type { CompStatus } from '../types/api'

type ListingMapProps = {
  onMarkerClick: (listing: ListingSummary) => void
}

type RescrapeState = 'idle' | 'loading' | 'queued' | 'error'

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function summaryFromDetail(
  detail: Awaited<ReturnType<typeof fetchListingDetail>>,
): ListingSummary {
  return {
    id: detail.id,
    airbnbId: detail.airbnbId,
    title: detail.title,
    latitude: detail.latitude,
    longitude: detail.longitude,
    city: detail.city,
    neighborhood: detail.neighborhood,
    rating: detail.rating,
    reviewCount: detail.reviewCount,
    imageUrl: detail.imageUrl,
    priceTonight: detail.priceTonight,
    availableTonight: detail.availableTonight,
    nextAvailablePrice: detail.nextAvailablePrice,
    nextAvailableDate: detail.nextAvailableDate,
    propertyType: detail.propertyType,
    roomType: detail.roomType,
    bedrooms: detail.bedrooms,
    bathrooms: detail.bathrooms,
    beds: detail.beds,
    inPortfolio: detail.inPortfolio,
    discoveredNearby: detail.discoveredNearby,
  }
}

export function ListingMap({ onMarkerClick }: ListingMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map())
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const popupRef = useRef<maplibregl.Popup | null>(null)
  const popupContainerRef = useRef<HTMLDivElement | null>(null)
  const popupRootRef = useRef<Root | null>(null)
  const pollAbortRef = useRef<AbortController | null>(null)

  const listings = useFilteredListings()
  const allListings = useListingsStore((s) => s.listings)
  const listingsByIdRef = useRef(new Map<string, ListingSummary>())
  listingsByIdRef.current = new Map(allListings.map((listing) => [listing.id, listing]))
  const selectedId = useListingsStore((s) => s.selectedId)
  const setSelectedId = useListingsStore((s) => s.setSelectedId)
  const patchListing = useListingsStore((s) => s.patchListing)
  const setViewport = useMapViewportStore((s) => s.setViewport)
  const flyToTarget = useMapViewportStore((s) => s.flyToTarget)
  const clearFlyToTarget = useMapViewportStore((s) => s.clearFlyToTarget)
  const onBoundsChange = useListingsStore.getState().setLoading
  const portfolioItems = usePortfolioStore((s) => s.items)
  const selectedPortfolioId = usePortfolioStore((s) => s.selectedPortfolioId)
  const loadCompListings = usePortfolioStore((s) => s.loadCompListings)

  const [rescrapeState, setRescrapeState] = useState<RescrapeState>('idle')
  const [rescrapeError, setRescrapeError] = useState<string | null>(null)
  const [compStatuses, setCompStatuses] = useState<Record<string, CompStatus>>({})
  const [compStatusLoading, setCompStatusLoading] = useState(false)
  const [compStatusError, setCompStatusError] = useState<string | null>(null)

  const syncBounds = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    const b = map.getBounds()
    setViewport({
      center: [map.getCenter().lng, map.getCenter().lat],
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      pitch: map.getPitch(),
      bounds: {
        north: b.getNorth(),
        south: b.getSouth(),
        east: b.getEast(),
        west: b.getWest(),
      },
    })
  }, [setViewport])

  const scheduleBoundsSync = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    onBoundsChange(true)
    debounceRef.current = setTimeout(() => {
      syncBounds()
    }, 1000)
  }, [syncBounds, onBoundsChange])

  const handleRescrape = useCallback(
    async (listingId: string) => {
      pollAbortRef.current?.abort()
      const controller = new AbortController()
      pollAbortRef.current = controller

      setRescrapeState('loading')
      setRescrapeError(null)

      try {
        const before = await fetchListingDetail(listingId)
        const scrapedAtBefore = before.lastScrapedAt
        await enqueueListingScrape(listingId)
        setRescrapeState('queued')

        for (let attempt = 0; attempt < 120; attempt += 1) {
          if (controller.signal.aborted) return
          await sleep(2_500)
          const detail = await fetchListingDetail(listingId)
          if (
            detail.lastScrapedAt &&
            detail.lastScrapedAt !== scrapedAtBefore
          ) {
            patchListing(listingId, summaryFromDetail(detail))
            setRescrapeState('idle')
            return
          }
        }

        setRescrapeState('error')
        setRescrapeError('Scrape is taking longer than expected. Try again soon.')
      } catch (e) {
        setRescrapeState('error')
        setRescrapeError(
          e instanceof Error ? e.message : 'Failed to queue scrape',
        )
      }
    },
    [patchListing],
  )

  const handleCompStatusChange = useCallback(
    async (listingId: string, portfolioListingId: string, status: CompStatus) => {
      setCompStatusLoading(true)
      setCompStatusError(null)
      try {
        const statuses = await setListingCompStatus({
          listingId,
          portfolioListingId,
          status,
        })
        setCompStatuses(statuses)
        if (selectedPortfolioId === portfolioListingId) {
          await loadCompListings(selectedPortfolioId)
        }
      } catch (e) {
        setCompStatusError(e instanceof Error ? e.message : 'Failed to update comp status')
      } finally {
        setCompStatusLoading(false)
      }
    },
    [loadCompListings, selectedPortfolioId],
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container || mapRef.current) return

    const hasMapTiler = Boolean(import.meta.env.VITE_MAPTILER_API_KEY)
    const map = new maplibregl.Map({
      container,
      style: appMapStyle('streets-v2', hasMapTiler),
      center: [-122.4194, 37.7749],
      zoom: 12,
      attributionControl: false,
    })

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')

    map.on('load', () => syncBounds())
    map.on('moveend', scheduleBoundsSync)
    map.on('zoomend', scheduleBoundsSync)

    mapRef.current = map
    popupRef.current = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      className: 'listing-popup',
      offset: 16,
    })

    const onMapClick = () => {
      useListingsStore.getState().setSelectedId(null)
    }
    map.on('click', onMapClick)

    return () => {
      map.off('click', onMapClick)
      pollAbortRef.current?.abort()
      if (debounceRef.current) clearTimeout(debounceRef.current)
      popupRootRef.current?.unmount()
      popupRootRef.current = null
      popupRef.current?.remove()
      for (const marker of markersRef.current.values()) marker.remove()
      markersRef.current.clear()
      map.remove()
      mapRef.current = null
    }
  }, [scheduleBoundsSync, syncBounds])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const existing = markersRef.current
    const nextIds = new Set(listings.map((l) => l.id))

    for (const [id, marker] of existing) {
      if (!nextIds.has(id)) {
        marker.remove()
        existing.delete(id)
      }
    }

    for (const listing of listings) {
      if (listing.latitude == null || listing.longitude == null) continue
      const priceLabel = formatMarkerPrice(listing)
      const isSelected = listing.id === selectedId
      const isAvailableTonight = listing.availableTonight === true
      const isNextAvailable =
        !isAvailableTonight && listing.nextAvailablePrice != null
      const isPortfolio = listing.inPortfolio
      const isNearbyComp = listing.discoveredNearby && !listing.inPortfolio

      let marker = existing.get(listing.id)
      if (!marker) {
        const anchor = document.createElement('div')
        anchor.className = 'price-marker-anchor'
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'price-marker'
        const listingId = listing.id
        el.addEventListener('click', (e) => {
          e.stopPropagation()
          const current = listingsByIdRef.current.get(listingId)
          if (current) onMarkerClick(current)
        })
        anchor.appendChild(el)
        marker = new maplibregl.Marker({ element: anchor, anchor: 'center' })
          .setLngLat([listing.longitude, listing.latitude])
          .addTo(map)
        existing.set(listing.id, marker)
      } else {
        marker.setLngLat([listing.longitude, listing.latitude])
      }

      const anchor = marker.getElement()
      const el = anchor.querySelector('button.price-marker')
      if (!(el instanceof HTMLButtonElement)) continue
      el.className = 'price-marker'
      el.textContent = priceLabel
      el.classList.toggle('selected', isSelected)
      el.classList.toggle('available-tonight', isAvailableTonight)
      el.classList.toggle('next-available', isNextAvailable)
      el.classList.toggle('portfolio', isPortfolio && !isAvailableTonight)
      el.classList.toggle('portfolio-tonight', isPortfolio && isAvailableTonight)
      el.classList.toggle('nearby-comp', isNearbyComp && !isAvailableTonight)
      el.classList.toggle('nearby-comp-tonight', isNearbyComp && isAvailableTonight)
      el.setAttribute(
        'aria-label',
        `${listing.title}${isAvailableTonight ? ', available tonight' : isNextAvailable ? ', next available night' : ''}${isPortfolio ? ' (portfolio)' : isNearbyComp ? ' (nearby comp)' : ''}`,
      )
    }
  }, [listings, selectedId, onMarkerClick])

  useEffect(() => {
    if (!selectedId) return
    if (!listings.some((listing) => listing.id === selectedId)) {
      setSelectedId(null)
    }
  }, [listings, selectedId, setSelectedId])

  useEffect(() => {
    setRescrapeState('idle')
    setRescrapeError(null)
    pollAbortRef.current?.abort()
  }, [selectedId])

  useEffect(() => {
    if (!selectedId || portfolioItems.length === 0) {
      setCompStatuses({})
      setCompStatusError(null)
      return
    }

    let cancelled = false
    setCompStatusLoading(true)
    setCompStatusError(null)

    void fetchListingCompStatuses(selectedId)
      .then((statuses) => {
        if (!cancelled) setCompStatuses(statuses)
      })
      .catch(() => {
        if (!cancelled) setCompStatuses({})
      })
      .finally(() => {
        if (!cancelled) setCompStatusLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [selectedId, portfolioItems.length])

  useEffect(() => {
    const map = mapRef.current
    const popup = popupRef.current
    if (!map || !popup || !selectedId) {
      popup?.remove()
      return
    }

    const listing = listings.find((l) => l.id === selectedId)
    if (!listing || listing.latitude == null || listing.longitude == null) {
      popup.remove()
      return
    }

    if (!popupContainerRef.current) {
      popupContainerRef.current = document.createElement('div')
    }
    const container = popupContainerRef.current

    if (!popupRootRef.current) {
      popupRootRef.current = createRoot(container)
    }

    popupRootRef.current.render(
      <ListingMapPopup
        listing={listing}
        portfolioItems={portfolioItems}
        compStatuses={compStatuses}
        compStatusLoading={compStatusLoading}
        compStatusError={compStatusError}
        onCompStatusChange={(portfolioListingId, status) => {
          void handleCompStatusChange(listing.id, portfolioListingId, status)
        }}
        rescrapeState={rescrapeState}
        rescrapeError={rescrapeError}
        onRescrape={() => {
          void handleRescrape(listing.id)
        }}
      />,
    )

    popup
      .setLngLat([listing.longitude, listing.latitude])
      .setDOMContent(container)
      .addTo(map)
  }, [selectedId, listings, portfolioItems, compStatuses, compStatusLoading, compStatusError, rescrapeState, rescrapeError, handleRescrape, handleCompStatusChange])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !flyToTarget) return

    const point: [number, number] = [
      flyToTarget.longitude,
      flyToTarget.latitude,
    ]
    const bounds = map.getBounds()
    const inView = bounds.contains(point)

    if (!inView) {
      map.flyTo({
        center: point,
        zoom: Math.max(map.getZoom(), 14),
        duration: 900,
        essential: true,
      })
    }

    clearFlyToTarget()
  }, [flyToTarget, clearFlyToTarget])

  return <div ref={containerRef} className="h-full w-full" />
}
