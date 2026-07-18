import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useRef } from 'react'
import type { ListingSummary } from '../types/api'
import { useListingsStore } from '../stores/listings'
import { useMapViewportStore } from '../stores/map-viewport'
import { appMapStyle } from '../lib/tiles'

type ListingMapProps = {
  onMarkerClick: (listing: ListingSummary) => void
}

function formatMarkerPrice(listing: ListingSummary): string {
  if (listing.availableTonight === false) return 'N/A'
  if (listing.priceTonight != null) return `$${listing.priceTonight}`
  return '—'
}

export function ListingMap({ onMarkerClick }: ListingMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map())
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const popupRef = useRef<maplibregl.Popup | null>(null)

  const listings = useListingsStore((s) => s.listings)
  const selectedId = useListingsStore((s) => s.selectedId)
  const setViewport = useMapViewportStore((s) => s.setViewport)
  const flyToTarget = useMapViewportStore((s) => s.flyToTarget)
  const clearFlyToTarget = useMapViewportStore((s) => s.clearFlyToTarget)
  const onBoundsChange = useListingsStore.getState().setLoading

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
      if (debounceRef.current) clearTimeout(debounceRef.current)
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

    popup
      .setLngLat([listing.longitude, listing.latitude])
      .setHTML(
        `<div style="min-width:180px">
          <div style="font-weight:600;margin-bottom:4px">${listing.title}</div>
          <div style="font-size:13px;color:#717171">${listing.neighborhood ?? listing.city ?? ''}</div>
          <div style="margin-top:8px;font-weight:600">${formatMarkerPrice(listing)}<span style="font-weight:400;color:#717171"> / night</span></div>
        </div>`,
      )
      .addTo(map)
  }, [selectedId, listings])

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
