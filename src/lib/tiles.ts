import { defaultRasterMapId, isAllowedRasterMapId } from './map-styles'

export function mapTilerRasterUrl(
  key: string,
  mapIdFromQuery: string | null | undefined,
): string {
  const q = mapIdFromQuery?.trim()
  const mapId = q && isAllowedRasterMapId(q) ? q : defaultRasterMapId()
  return `https://api.maptiler.com/maps/${encodeURIComponent(mapId)}/256/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`
}

export function appMapTileUrlTemplate(rasterMapId: string): string {
  const base =
    typeof window === 'undefined'
      ? 'http://localhost:3021'
      : window.location.origin
  const q = `?map=${encodeURIComponent(rasterMapId)}`
  return `${base}/api/map-tiles/{z}/{x}/{y}.png${q}`
}

export function appMapStyle(rasterMapId: string, useProxy: boolean) {
  const tiles = useProxy
    ? [appMapTileUrlTemplate(rasterMapId)]
    : [
        `https://tile.openstreetmap.org/{z}/{x}/{y}.png`,
      ]

  return {
    version: 8 as const,
    sources: {
      basemap: {
        type: 'raster' as const,
        tiles,
        tileSize: 256,
        attribution: useProxy
          ? '&copy; MapTiler &copy; OpenStreetMap contributors'
          : '&copy; OpenStreetMap contributors',
      },
    },
    layers: [
      {
        id: 'basemap',
        type: 'raster' as const,
        source: 'basemap',
      },
    ],
  }
}

export function mapTilerTransformRequest(url: string): { url: string } {
  return { url }
}
