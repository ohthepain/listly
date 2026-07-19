import { prisma } from '../db'
import {
  DEFAULT_DISCOVER_RADIUS_KM,
  discoverNearbyListingIds,
  listingUrlForDiscoveredId,
} from '../scraper/discover-nearby'
import { scrapeListing } from '../scraper'
import { ensureScrapeTarget } from '../listings/upsert'
import { appendJobLog } from './job-log'
import { persistScrapedListing } from './persist-scrape'

export const DISCOVER_NEARBY_QUEUE = 'discover_nearby_listings'

export type DiscoverNearbyPayload = {
  seedListingId: string
  radiusKm?: number
  dryRun?: boolean
}

export type DiscoverNearbyJobResult = {
  dryRun: boolean
  seedListingId: string
  seedTitle: string
  radiusKm: number
  searchModes: string[]
  discoveredCount: number
  newCount: number
  updatedCount: number
  scrapedOk: number
  scrapedFailed: number
  results: Array<{
    airbnbId: string
    ok: boolean
    isNew?: boolean
    title?: string
    message?: string
  }>
}

export async function handleDiscoverNearbyBatch(
  jobs: Array<{ id: string; data: DiscoverNearbyPayload }>,
) {
  for (const job of jobs) {
    const dryRun = job.data.dryRun === true
    const radiusKm = job.data.radiusKm ?? DEFAULT_DISCOVER_RADIUS_KM
    const searchModes: string[] = [
      'map-radius',
      'flexible-dates',
      'one-night',
      'flexible-window',
    ]

    appendJobLog(
      job.id,
      `Starting nearby discovery job (${dryRun ? 'dry run' : 'live'}) for listing ${job.data.seedListingId}`,
    )

    const seedListing = await prisma.listing.findUnique({
      where: { id: job.data.seedListingId },
    })
    if (!seedListing) {
      appendJobLog(job.id, 'Seed listing not found', 'error')
      return { ok: false, error: 'seed listing not found' }
    }
    if (seedListing.latitude == null || seedListing.longitude == null) {
      appendJobLog(job.id, 'Seed listing is missing coordinates', 'error')
      return { ok: false, error: 'seed listing missing coordinates' }
    }

    const lat = Number(seedListing.latitude)
    const lng = Number(seedListing.longitude)
    if (seedListing.city?.trim()) {
      searchModes.push('city-query')
    }

    appendJobLog(
      job.id,
      `Discovering comps near ${seedListing.title} (${lat.toFixed(4)}, ${lng.toFixed(4)}) — ${radiusKm}km (~${(radiusKm / 1.609).toFixed(1)} mi)${seedListing.city ? `, city: ${seedListing.city}` : ''}. Using flexible + dated Airbnb searches with pagination.`,
    )

    const discoveredIds = await discoverNearbyListingIds({
      latitude: lat,
      longitude: lng,
      city: seedListing.city,
      country: seedListing.country,
      seedAirbnbId: seedListing.airbnbId ?? undefined,
      excludeAirbnbIds: seedListing.airbnbId ? [seedListing.airbnbId] : undefined,
      radiusKm,
      onLog: (message, level) => appendJobLog(job.id, message, level),
    })

    appendJobLog(job.id, `Found ${discoveredIds.length} candidate listing(s) to scrape`)

    const existingRows =
      discoveredIds.length > 0
        ? await prisma.listing.findMany({
            where: { airbnbId: { in: discoveredIds } },
            select: { airbnbId: true },
          })
        : []
    const existingIds = new Set(
      existingRows
        .map((row) => row.airbnbId)
        .filter((id): id is string => id != null),
    )

    const results: DiscoverNearbyJobResult['results'] = []

    for (const airbnbId of discoveredIds) {
      const isNew = !existingIds.has(airbnbId)
      const url = listingUrlForDiscoveredId(airbnbId)
      appendJobLog(
        job.id,
        `Scraping nearby listing ${airbnbId}${isNew ? ' (new)' : ' (existing)'}…`,
      )

      try {
        if (!dryRun) {
          await ensureScrapeTarget(airbnbId, url, {
            seedListingId: seedListing.id,
          })
        }

        const scraped = await scrapeListing(airbnbId, url, {
          onLog: (message, level) => appendJobLog(job.id, message, level),
        })
        const pricedBlocks = scraped.calendarBlocks.filter(
          (block) => block.available && block.price != null,
        ).length

        if (dryRun) {
          appendJobLog(
            job.id,
            `Dry run OK — ${scraped.title} (${scraped.calendarBlocks.length} calendar blocks, ${pricedBlocks} priced)`,
          )
          results.push({ airbnbId, ok: true, isNew, title: scraped.title })
          continue
        }

        await persistScrapedListing({
          scraped,
          discoveredNearby: true,
        })

        appendJobLog(
          job.id,
          `Saved nearby ${airbnbId} — ${scraped.title} (${scraped.calendarBlocks.length} calendar blocks, ${pricedBlocks} priced)`,
        )
        results.push({ airbnbId, ok: true, isNew, title: scraped.title })
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e)
        appendJobLog(job.id, `Failed nearby ${airbnbId}: ${message}`, 'error')
        results.push({ airbnbId, ok: false, isNew, message })
      }
    }

    const okResults = results.filter((result) => result.ok)
    const failCount = results.length - okResults.length
    const newCount = okResults.filter((result) => result.isNew).length
    const updatedCount = okResults.filter((result) => !result.isNew).length

    appendJobLog(
      job.id,
      `Nearby discovery finished — ${discoveredIds.length} found, ${newCount} new, ${updatedCount} updated, ${okResults.length} scraped OK, ${failCount} failed`,
      failCount > 0 ? 'error' : 'info',
    )

    const output: DiscoverNearbyJobResult = {
      dryRun,
      seedListingId: seedListing.id,
      seedTitle: seedListing.title,
      radiusKm,
      searchModes,
      discoveredCount: discoveredIds.length,
      newCount,
      updatedCount,
      scrapedOk: okResults.length,
      scrapedFailed: failCount,
      results,
    }

    return output
  }
}
