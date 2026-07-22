import { getBoss } from './boss'
import {
  DISCOVER_NEARBY_QUEUE,
  type DiscoverNearbyPayload,
} from './discover-nearby'
import { SCRAPE_LISTINGS_QUEUE, type ScrapeListingsPayload } from './scrape'

export async function enqueueScrapeListings(
  payload: ScrapeListingsPayload = {},
): Promise<string> {
  const boss = await getBoss()
  const today = new Date().toISOString().slice(0, 10)
  const singletonKey =
    payload.airbnbIds?.length === 1
      ? `scrape-${payload.airbnbIds[0]}-${Date.now()}`
      : payload.manual
        ? `scrape-manual-${Date.now()}`
        : `scrape-${today}`
  const id = await boss.send(SCRAPE_LISTINGS_QUEUE, payload, {
    singletonKey,
    retryLimit: 2,
    retryDelay: 60,
  })
  if (!id) throw new Error('Failed to enqueue scrape job')
  return id
}

export async function enqueueScrapeListing(airbnbId: string): Promise<string> {
  return enqueueScrapeListings({ airbnbIds: [airbnbId] })
}

export async function enqueueDiscoverNearby(
  payload: DiscoverNearbyPayload,
): Promise<string> {
  const boss = await getBoss()
  const id = await boss.send(DISCOVER_NEARBY_QUEUE, payload, {
    singletonKey: `discover-${payload.seedListingId}-${Date.now()}`,
    retryLimit: 1,
    retryDelay: 120,
  })
  if (!id) throw new Error('Failed to enqueue discover-nearby job')
  return id
}

export const NIGHTLY_SCRAPE_CRON = '0 6 * * *'
export const NIGHTLY_SCRAPE_TIMEZONE = 'UTC'

export async function scheduleDailyScrape(): Promise<void> {
  const boss = await getBoss()
  await boss.schedule(SCRAPE_LISTINGS_QUEUE, NIGHTLY_SCRAPE_CRON, {}, {
    tz: NIGHTLY_SCRAPE_TIMEZONE,
  })
}

export type { ScrapeListingsPayload, DiscoverNearbyPayload }
