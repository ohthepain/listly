import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { ListingSummary } from '../types/api'
import {
  enqueueListingScrape,
  fetchListingDetail,
} from '../lib/api'
import { useListingsStore } from '../stores/listings'
import { useMapViewportStore } from '../stores/map-viewport'
import { appMapStyle } from '../lib/tiles'
import { ListingMapPopup } from './ListingMapPopup'

type ListingMapProps = {
  onMarkerClick: (listing: ListingSummary) => void
}

type RescrapeState = 'idle' | 'loading' | 'queued' | 'error'

function formatMarkerPrice(listing: ListingSummary): string {
  if (listing.availableTonight === false) return 'N/A'
  if (listing.priceTonight != null) return `$${listing.priceTonight}`
  return '—'
}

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

  const listings = useListingsStore((s) => s.listings)
  const selectedId = useListingsStore((s) => s.selectedId)
  const patchListing = useListingsStore((s) => s.patchListing)
  const setViewport = useMapViewportStore((s) => s.setViewport)
  const flyToTarget = useMapViewportStore((s) => s.flyToTarget)
  const clearFlyToTarget = useMapViewportStore((s) => s.clearFlyToTarget)
  const onBoundsChange = useListingsStore.getState().setLoading

  const [rescrapeState, setRescrapeState] = useState<RescrapeState>('idle')
  const [rescrapeError, setRescrapeError] = useState<string | null>(null)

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
      closeButton: true,
      closeOnClick: false,
      className: 'listing-popup',
      offset: 16,
    })

    return () => {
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
      const isUnavailable = listing.availableTonight === false

      let marker = existing.get(listing.id)
      if (!marker) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'price-marker'
        el.addEventListener('click', (e) => {
          e.stopPropagation()
          onMarkerClick(listing)
        })
        marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([listing.longitude, listing.latitude])
          .addTo(map)
        existing.set(listing.id, marker)
      } else {
        marker.setLngLat([listing.longitude, listing.latitude])
      }

      const el = marker.getElement()
      el.textContent = priceLabel
      el.classList.toggle('selected', isSelected)
      el.classList.toggle('unavailable', isUnavailable)
    }
  }, [listings, selectedId, onMarkerClick])

  useEffect(() => {
    setRescrapeState('idle')
    setRescrapeError(null)
    pollAbortRef.current?.abort()
  }, [selectedId])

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
  }, [selectedId, listings, rescrapeState, rescrapeError, handleRescrape])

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
