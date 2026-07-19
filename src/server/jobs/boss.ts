import { PgBoss } from 'pg-boss'
import {
  DISCOVER_NEARBY_QUEUE,
  handleDiscoverNearbyBatch,
} from './discover-nearby'
import { handleScrapeListingsBatch, SCRAPE_LISTINGS_QUEUE } from './scrape'

let boss: PgBoss | null = null
let startPromise: Promise<PgBoss> | null = null
let registered = false

export async function getBoss(): Promise<PgBoss> {
  if (boss) return boss
  if (startPromise) return startPromise
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error('DATABASE_URL is required for background jobs (pg-boss)')
  }
  startPromise = (async () => {
    const b = new PgBoss({ connectionString: url })
    await b.start()
    if (!registered) {
      await b.createQueue(SCRAPE_LISTINGS_QUEUE)
      await b.createQueue(DISCOVER_NEARBY_QUEUE)
      await b.work(
        SCRAPE_LISTINGS_QUEUE,
        {
          localConcurrency: 1,
          batchSize: 1,
          pollingIntervalSeconds: 10,
        },
        handleScrapeListingsBatch,
      )
      await b.work(
        DISCOVER_NEARBY_QUEUE,
        {
          localConcurrency: 1,
          batchSize: 1,
          pollingIntervalSeconds: 10,
        },
        handleDiscoverNearbyBatch,
      )
      registered = true
    }
    boss = b
    return b
  })()
  return startPromise
}
