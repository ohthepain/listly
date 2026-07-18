import { getBoss } from './boss'
import { SCRAPE_LISTINGS_QUEUE, type ScrapeListingsPayload } from './scrape'

export async function enqueueScrapeListings(
  payload: ScrapeListingsPayload = {},
): Promise<string> {
  const boss = await getBoss()
  const today = new Date().toISOString().slice(0, 10)
  const singletonKey =
    payload.airbnbIds?.length === 1
      ? `scrape-${payload.airbnbIds[0]}-${Date.now()}`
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

export async function scheduleDailyScrape(): Promise<void> {
  const boss = await getBoss()
  await boss.schedule(SCRAPE_LISTINGS_QUEUE, '0 6 * * *', {}, {
    tz: 'UTC',
  })
}

export type { ScrapeListingsPayload }
