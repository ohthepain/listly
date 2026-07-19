import { getScraperBrowser, createScraperContext } from './browser'
import { flattenNiobePayloads } from './extract'
import { airbnbRoomUrl } from './parse-url'

export type DiscoverLogFn = (
  message: string,
  level?: 'info' | 'error',
) => void

/** ~5 miles — default comp search radius when no city query is available. */
export const DEFAULT_DISCOVER_RADIUS_KM = 8
export const DEFAULT_DISCOVER_MAX_RESULTS = 200
export const DEFAULT_DISCOVER_MAX_PAGES = 8
export const DISCOVER_PAGE_SIZE = 18

type DiscoverSearchMode = 'flexible' | 'one-night' | 'flexible-window'

const SEARCH_MODE_LABELS: Record<DiscoverSearchMode, string> = {
  flexible: 'flexible weekend/week (no fixed dates)',
  'one-night': '1-night stay tomorrow',
  'flexible-window': '3-night window ±7 days',
}

function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function bboxFromRadius(lat: number, lng: number, radiusKm: number) {
  const latDelta = radiusKm / 111
  const lngDelta = radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)))
  return {
    ne_lat: lat + latDelta,
    sw_lat: lat - latDelta,
    ne_lng: lng + lngDelta,
    sw_lng: lng - lngDelta,
  }
}

function decodeDemandStayListingId(id: string): string | null {
  if (/^\d{10,}$/.test(id)) return id
  if (id.startsWith('DemandStayListing:')) {
    return id.replace('DemandStayListing:', '')
  }
  try {
    const decoded = Buffer.from(id, 'base64').toString('utf8')
    const match = decoded.match(/DemandStayListing:(\d{10,})/)
    return match?.[1] ?? null
  } catch {
    return null
  }
}

function collectListingIdsFromStaysSearch(root: unknown): string[] {
  const ids = new Set<string>()

  function walk(node: unknown) {
    if (node == null || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const item of node) walk(item)
      return
    }

    const record = node as Record<string, unknown>
    if (typeof record.id === 'string') {
      const decoded = decodeDemandStayListingId(record.id)
      if (decoded) ids.add(decoded)
    }

    const demandStayListing = record.demandStayListing
    if (demandStayListing && typeof demandStayListing === 'object') {
      const listingId = (demandStayListing as Record<string, unknown>).id
      if (typeof listingId === 'string') {
        const decoded = decodeDemandStayListingId(listingId)
        if (decoded) ids.add(decoded)
      }
    }

    for (const value of Object.values(record)) walk(value)
  }

  walk(root)
  return [...ids]
}

function collectListingIdsFromPayloads(payloads: unknown[]): string[] {
  const ids = new Set<string>()
  for (const root of flattenNiobePayloads(payloads)) {
    for (const id of collectListingIdsFromStaysSearch(root)) {
      ids.add(id)
    }
    const serialized = JSON.stringify(root)
    for (const match of serialized.matchAll(/\/rooms\/(\d{10,})/g)) {
      ids.add(match[1])
    }
    for (const match of serialized.matchAll(/DemandStayListing:(\d{10,})/g)) {
      ids.add(match[1])
    }
    for (const match of serialized.matchAll(/StayListing:(\d{10,})/g)) {
      ids.add(match[1])
    }
  }
  return [...ids]
}

function collectListingIdsFromDeferredState(html: string): string[] {
  const ids = new Set<string>()
  for (const match of html.matchAll(
    /<script[^>]+id="data-deferred-state[^"]*"[^>]*>([\s\S]*?)<\/script>/g,
  )) {
    try {
      const parsed = JSON.parse(match[1]) as {
        niobeClientData?: unknown[]
      }
      for (const tuple of parsed.niobeClientData ?? []) {
        if (!Array.isArray(tuple)) continue
        for (const id of collectListingIdsFromStaysSearch(tuple[1])) {
          ids.add(id)
        }
      }
    } catch {
      // ignore malformed SSR blobs
    }
  }
  return [...ids]
}

function discoverNearbyListingIdsMock(args: {
  latitude: number
  longitude: number
  excludeAirbnbIds?: string[]
  maxResults: number
  seedAirbnbId?: string
}): string[] {
  const seed = [...(args.seedAirbnbId ?? 'seed')].reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  )
  const ids: string[] = []
  for (let index = 0; index < args.maxResults + 5; index += 1) {
    const suffix = String((seed + index * 7919) % 9000000000000 + 1000000000000)
    const airbnbId = suffix.slice(0, 13)
    if (args.excludeAirbnbIds?.includes(airbnbId)) continue
    ids.push(airbnbId)
    if (ids.length >= args.maxResults) break
  }
  return ids
}

function applySearchDateParams(url: URL, mode: DiscoverSearchMode) {
  url.searchParams.set('adults', '1')
  url.searchParams.delete('checkin')
  url.searchParams.delete('checkout')
  url.searchParams.delete('flexible_date_search_filter_type')
  url.searchParams.delete('flexible_trip_lengths[]')

  switch (mode) {
    case 'flexible':
      url.searchParams.append('flexible_trip_lengths[]', 'weekend')
      url.searchParams.append('flexible_trip_lengths[]', 'week')
      break
    case 'one-night': {
      const checkin = new Date()
      checkin.setUTCDate(checkin.getUTCDate() + 1)
      const checkout = new Date(checkin)
      checkout.setUTCDate(checkout.getUTCDate() + 1)
      url.searchParams.set('checkin', formatDateOnly(checkin))
      url.searchParams.set('checkout', formatDateOnly(checkout))
      break
    }
    case 'flexible-window': {
      const checkin = new Date()
      checkin.setUTCDate(checkin.getUTCDate() + 7)
      const checkout = new Date(checkin)
      checkout.setUTCDate(checkout.getUTCDate() + 3)
      url.searchParams.set('checkin', formatDateOnly(checkin))
      url.searchParams.set('checkout', formatDateOnly(checkout))
      url.searchParams.set('flexible_date_search_filter_type', '3')
      break
    }
  }
}

function buildMapSearchBaseUrl(
  latitude: number,
  longitude: number,
  radiusKm: number,
) {
  const bbox = bboxFromRadius(latitude, longitude, radiusKm)
  const url = new URL('https://www.airbnb.com/s/homes')
  url.searchParams.set('search_by_map', 'true')
  url.searchParams.set('refinement_paths[]', '/homes')
  url.searchParams.set('ne_lat', bbox.ne_lat.toFixed(6))
  url.searchParams.set('ne_lng', bbox.ne_lng.toFixed(6))
  url.searchParams.set('sw_lat', bbox.sw_lat.toFixed(6))
  url.searchParams.set('sw_lng', bbox.sw_lng.toFixed(6))
  return { url, bbox }
}

function buildCitySearchBaseUrl(city: string, country?: string | null) {
  const query = country?.trim() ? `${city.trim()}, ${country.trim()}` : city.trim()
  const url = new URL('https://www.airbnb.com/s/homes')
  url.searchParams.set('refinement_paths[]', '/homes')
  url.searchParams.set('query', query)
  return { url, query }
}

function withPagination(base: URL, itemsOffset: number) {
  const url = new URL(base.toString())
  url.searchParams.set('items_offset', String(itemsOffset))
  url.searchParams.set('section_offset', '0')
  if (itemsOffset > 0) {
    url.searchParams.set('pagination_search', 'true')
  } else {
    url.searchParams.delete('pagination_search')
  }
  return url
}

async function fetchListingIdsFromSearchUrl(
  url: URL,
  onLog?: DiscoverLogFn,
): Promise<string[]> {
  const log = onLog ?? (() => {})
  const browser = await getScraperBrowser()
  const context = await createScraperContext(browser)
  const page = await context.newPage()
  const jsonPayloads: unknown[] = []

  page.on('response', async (response) => {
    if (response.status() !== 200) return
    const contentType = response.headers()['content-type'] ?? ''
    if (!contentType.includes('json')) return
    if (!response.url().includes('airbnb')) return
    try {
      jsonPayloads.push(await response.json())
    } catch {
      // ignore non-json bodies
    }
  })

  try {
    await page.goto(url.toString(), {
      waitUntil: 'domcontentloaded',
      timeout: Number(process.env.SCRAPER_TIMEOUT_MS ?? 60_000),
    })
    await page.waitForTimeout(Number(process.env.SCRAPER_WAIT_MS ?? 4_000))

    const html = await page.content()
    const htmlIds = [...html.matchAll(/\/rooms\/(\d{10,})/g)].map((match) => match[1])
    const payloadIds = collectListingIdsFromPayloads(jsonPayloads)
    const ssrIds = collectListingIdsFromDeferredState(html)
    const unique = [...new Set([...payloadIds, ...ssrIds, ...htmlIds])]
    log(
      `Search page returned ${unique.length} id(s) (${payloadIds.length} API, ${ssrIds.length} SSR, ${htmlIds.length} HTML)`,
    )
    return unique
  } finally {
    await context.close()
  }
}

async function collectFromSearchStrategy(args: {
  baseUrl: URL
  mode: DiscoverSearchMode
  scopeLabel: string
  maxPages: number
  collected: Set<string>
  onLog?: DiscoverLogFn
}) {
  const log = args.onLog ?? (() => {})
  const datedBase = new URL(args.baseUrl.toString())
  applySearchDateParams(datedBase, args.mode)
  log(
    `Searching ${args.scopeLabel} — ${SEARCH_MODE_LABELS[args.mode]}`,
  )

  for (let pageIndex = 0; pageIndex < args.maxPages; pageIndex += 1) {
    const itemsOffset = pageIndex * DISCOVER_PAGE_SIZE
    const pageUrl = withPagination(datedBase, itemsOffset)
    log(
      `  page ${pageIndex + 1}/${args.maxPages} (offset ${itemsOffset})…`,
    )
    const pageIds = await fetchListingIdsFromSearchUrl(pageUrl, log)
    if (pageIds.length === 0) {
      log(`  page ${pageIndex + 1} returned no ids — stopping pagination`)
      break
    }

    let newCount = 0
    for (const id of pageIds) {
      if (!args.collected.has(id)) {
        args.collected.add(id)
        newCount += 1
      }
    }
    log(`  page ${pageIndex + 1}: ${pageIds.length} id(s), ${newCount} new`)

    if (newCount === 0) {
      log(`  no new ids on page ${pageIndex + 1} — stopping pagination`)
      break
    }
    if (pageIds.length < DISCOVER_PAGE_SIZE) {
      log(`  short page (${pageIds.length} < ${DISCOVER_PAGE_SIZE}) — stopping pagination`)
      break
    }
  }
}

export async function discoverNearbyListingIds(args: {
  latitude: number
  longitude: number
  city?: string | null
  country?: string | null
  excludeAirbnbIds?: string[]
  seedAirbnbId?: string
  radiusKm?: number
  maxResults?: number
  maxPages?: number
  onLog?: DiscoverLogFn
}): Promise<string[]> {
  const log = args.onLog ?? (() => {})
  const radiusKm =
    args.radiusKm ??
    Number(process.env.DISCOVER_NEARBY_RADIUS_KM ?? DEFAULT_DISCOVER_RADIUS_KM)
  const maxResults =
    args.maxResults ??
    Number(process.env.DISCOVER_NEARBY_MAX ?? DEFAULT_DISCOVER_MAX_RESULTS)
  const maxPages =
    args.maxPages ??
    Number(process.env.DISCOVER_NEARBY_MAX_PAGES ?? DEFAULT_DISCOVER_MAX_PAGES)

  if (process.env.SCRAPER_MOCK === 'true') {
    const ids = discoverNearbyListingIdsMock({
      latitude: args.latitude,
      longitude: args.longitude,
      excludeAirbnbIds: args.excludeAirbnbIds,
      maxResults,
      seedAirbnbId: args.seedAirbnbId,
    })
    log(`Mock discovery found ${ids.length} listing id(s) within ${radiusKm}km`)
    return ids
  }

  const collected = new Set<string>()
  const searchModes: DiscoverSearchMode[] = [
    'flexible',
    'one-night',
    'flexible-window',
  ]

  const { url: mapBaseUrl, bbox } = buildMapSearchBaseUrl(
    args.latitude,
    args.longitude,
    radiusKm,
  )
  log(
    `Map area ${radiusKm}km (~${(radiusKm / 1.609).toFixed(1)} mi): (${bbox.sw_lat.toFixed(4)}, ${bbox.sw_lng.toFixed(4)}) → (${bbox.ne_lat.toFixed(4)}, ${bbox.ne_lng.toFixed(4)})`,
  )

  for (const mode of searchModes) {
    await collectFromSearchStrategy({
      baseUrl: mapBaseUrl,
      mode,
      scopeLabel: 'map area',
      maxPages,
      collected,
      onLog: log,
    })
  }

  const city = args.city?.trim()
  if (city) {
    const { url: cityBaseUrl, query } = buildCitySearchBaseUrl(city, args.country)
    log(`City search for "${query}"`)
    for (const mode of searchModes) {
      await collectFromSearchStrategy({
        baseUrl: cityBaseUrl,
        mode,
        scopeLabel: `city "${query}"`,
        maxPages,
        collected,
        onLog: log,
      })
    }
  }

  const unique = [...collected]
    .filter((id) => !args.excludeAirbnbIds?.includes(id))
    .slice(0, maxResults)

  log(
    `Discovery found ${unique.length} listing id(s) after dedupe/limit (${collected.size} raw, ${searchModes.length} date modes × pagination)`,
  )
  if (unique.length > 0) {
    log(`Sample ids: ${unique.slice(0, 5).join(', ')}`)
  }

  return unique
}

export function listingUrlForDiscoveredId(airbnbId: string): string {
  return airbnbRoomUrl(airbnbId)
}
