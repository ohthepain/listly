export const MapStyle = {
  Base: 'base-v4',
  Streets: 'streets-v2',
} as const

export type RasterMapId = string

export function defaultRasterMapId(): RasterMapId {
  return MapStyle.Streets
}

export function isAllowedRasterMapId(id: string): boolean {
  return Object.values(MapStyle).includes(id as (typeof MapStyle)[keyof typeof MapStyle])
}
