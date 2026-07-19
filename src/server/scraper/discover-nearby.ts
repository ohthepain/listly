import { getScraperBrowser, createScraperContext } from './browser'
import { flattenNiobePayloads } from './extract'
import { airbnbRoomUrl } from './parse-url'

export type DiscoverLogFn = (
  message: string,
  level?: 'info' | 'error',
) => void

/** ~5 miles — default comp search radius when no city query is available. */
export const DEFAULT_DISCOVER_RADIUS_KM = 8
export const DEFAULT_DISCOVER_MAX_RESULTS = 60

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

function collectListingIdsFromPayloads(payloads: unknown[]): string[] {
  const ids = new Set<string>()
  for (const root of flattenNiobePayloads(payloads)) {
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

function buildMapSearchUrl(latitude: number, longitude: number, radiusKm: number) {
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

function buildCitySearchUrl(city: string, country?: string | null) {
  const query = country?.trim() ? `${city.trim()}, ${country.trim()}` : city.trim()
  const url = new URL('https://www.airbnb.com/s/homes')
  url.searchParams.set('refinement_paths[]', '/homes')
  url.searchParams.set('query', query)
  return { url, query }
}

async function fetchListingIdsFromSearchUrl(
  url: URL,
  onLog?: DiscoverLogFn,
): Promise<{ payloadIds: string[]; htmlIds: string[] }> {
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
    log(
      `Search page returned ${payloadIds.length} id(s) in API payloads, ${htmlIds.length} in HTML`,
    )
    return { payloadIds, htmlIds }
  } finally {
    await context.close()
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
  onLog?: DiscoverLogFn
}): Promise<string[]> {
  const log = args.onLog ?? (() => {})
  const radiusKm =
    args.radiusKm ??
    Number(process.env.DISCOVER_NEARBY_RADIUS_KM ?? DEFAULT_DISCOVER_RADIUS_KM)
  const maxResults =
    args.maxResults ??
    Number(process.env.DISCOVER_NEARBY_MAX ?? DEFAULT_DISCOVER_MAX_RESULTS)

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
  const searchModes: string[] = []

  const { url: mapUrl, bbox } = buildMapSearchUrl(
    args.latitude,
    args.longitude,
    radiusKm,
  )
  log(
    `Map search within ${radiusKm}km (~${(radiusKm / 1.609).toFixed(1)} mi): (${bbox.sw_lat.toFixed(4)}, ${bbox.sw_lng.toFixed(4)}) → (${bbox.ne_lat.toFixed(4)}, ${bbox.ne_lng.toFixed(4)})`,
  )
  searchModes.push('map-radius')
  const mapResults = await fetchListingIdsFromSearchUrl(mapUrl, log)
  for (const id of [...mapResults.payloadIds, ...mapResults.htmlIds]) {
    collected.add(id)
  }

  const city = args.city?.trim()
  if (city) {
    const { url: cityUrl, query } = buildCitySearchUrl(city, args.country)
    log(`City search for "${query}"`)
    searchModes.push('city-query')
    const cityResults = await fetchListingIdsFromSearchUrl(cityUrl, log)
    for (const id of [...cityResults.payloadIds, ...cityResults.htmlIds]) {
      collected.add(id)
    }
  }

  const unique = [...collected]
    .filter((id) => !args.excludeAirbnbIds?.includes(id))
    .slice(0, maxResults)

  log(
    `Discovery found ${unique.length} listing id(s) via ${searchModes.join(' + ')} (${collected.size} before dedupe/limit)`,
  )
  if (unique.length > 0) {
    log(`Sample ids: ${unique.slice(0, 5).join(', ')}`)
  }

  return unique
}

export function listingUrlForDiscoveredId(airbnbId: string): string {
  return airbnbRoomUrl(airbnbId)
}
