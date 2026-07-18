import 'dotenv/config'
import { Hono } from 'hono'
import { getMapTilerApiKeyFromEnv } from '../../lib/server-maptiler-key'
import { mapTilerRasterUrl } from '../../lib/tiles'

export const mapTileRoutes = new Hono()

function parseTileParam(seg: string): number {
  const s = seg.replace(/\.(png|jpg|jpeg|webp|gif)$/i, '')
  return Number(s)
}

mapTileRoutes.get('/:z/:x/:y', async (c) => {
  const z = parseTileParam(c.req.param('z'))
  const x = parseTileParam(c.req.param('x'))
  const y = parseTileParam(c.req.param('y'))
  if (!Number.isInteger(z) || z < 0 || z > 22) {
    return c.text('Invalid z', 400)
  }
  const n = 2 ** z
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x >= n ||
    y >= n
  ) {
    return c.text('Invalid tile', 400)
  }

  const key = getMapTilerApiKeyFromEnv()
  if (!key) {
    return c.text(
      'Set VITE_MAPTILER_API_KEY in .env for map tiles, or use OpenStreetMap fallback in the UI',
      503,
    )
  }
  const mapQ = c.req.query('map') || undefined
  const upstream = mapTilerRasterUrl(key, mapQ)
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y))

  const r = await fetch(upstream, { headers: { Accept: 'image/png,image/*,*/*' } })
  if (!r.ok) return c.text(`Upstream tile error: ${r.status}`, 502)

  const body = await r.arrayBuffer()
  return c.body(body, 200, {
    'Content-Type': r.headers.get('content-type') ?? 'image/png',
    'Cache-Control': 'public, max-age=86400',
  })
})
