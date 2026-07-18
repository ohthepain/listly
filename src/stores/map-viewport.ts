import { create } from 'zustand'
import type { MapBounds } from '../lib/api'

export type MapFlyToTarget = {
  listingId: string
  longitude: number
  latitude: number
}

export type MapViewportState = {
  center: [number, number]
  zoom: number
  bearing: number
  pitch: number
  bounds: MapBounds | null
  flyToTarget: MapFlyToTarget | null
  setViewport: (patch: Partial<Omit<MapViewportState, 'setViewport' | 'setFlyToTarget' | 'clearFlyToTarget'>>) => void
  setFlyToTarget: (target: MapFlyToTarget) => void
  clearFlyToTarget: () => void
}

export const useMapViewportStore = create<MapViewportState>((set) => ({
  center: [-122.4194, 37.7749],
  zoom: 12,
  bearing: 0,
  pitch: 0,
  bounds: null,
  flyToTarget: null,
  setViewport: (patch) => set((s) => ({ ...s, ...patch })),
  setFlyToTarget: (flyToTarget) => set({ flyToTarget }),
  clearFlyToTarget: () => set({ flyToTarget: null }),
}))
