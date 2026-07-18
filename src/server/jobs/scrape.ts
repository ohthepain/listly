import { prisma } from '../db'
import { appendJobLog } from './job-log'
import { scrapeListing } from '../scraper'

export const SCRAPE_LISTINGS_QUEUE = 'scrape_listings'

export type ScrapeListingsPayload = {
  targetIds?: string[]
  airbnbIds?: string[]
  dryRun?: boolean
}

export async function handleScrapeListingsBatch(
  jobs: Array<{ id: string; data: ScrapeListingsPayload }>,
) {
  for (const job of jobs) {
    const dryRun = job.data.dryRun === true
    appendJobLog(
      job.id,
      `Starting scrape job (${dryRun ? 'dry run' : 'live'})${
        job.data.airbnbIds?.length
          ? ` for ${job.data.airbnbIds.join(', ')}`
          : ''
      }`,
    )

    const targets = await prisma.scrapeTarget.findMany({
      where: {
        enabled: true,
        ...(job.data.targetIds?.length
          ? { id: { in: job.data.targetIds } }
          : {}),
        ...(job.data.airbnbIds?.length
          ? { airbnbId: { in: job.data.airbnbIds } }
          : {}),
      },
    })

    appendJobLog(job.id, `Found ${targets.length} scrape target(s)`)

    const results: Array<{ airbnbId: string; ok: boolean; message?: string }> =
      []

    for (const target of targets) {
      appendJobLog(job.id, `Scraping ${target.airbnbId}…`)
      try {
        const scraped = await scrapeListing(
          target.airbnbId,
          target.url ?? undefined,
          {
            onLog: (message, level) => appendJobLog(job.id, message, level),
          },
        )
        const pricedBlocks = scraped.calendarBlocks.filter(
          (block) => block.available && block.price != null,
        ).length
        if (dryRun) {
          appendJobLog(
            job.id,
            `Dry run OK — ${scraped.title} (${scraped.calendarBlocks.length} calendar blocks, ${pricedBlocks} priced)`,
          )
          results.push({ airbnbId: target.airbnbId, ok: true })
          continue
        }

        const observedAt = new Date()
        await prisma.$transaction(async (tx) => {
          const listing = await tx.listing.upsert({
            where: { airbnbId: target.airbnbId },
            create: {
              airbnbId: scraped.airbnbId,
              url: scraped.url,
              title: scraped.title,
              latitude: scraped.latitude,
              longitude: scraped.longitude,
              city: scraped.city,
              neighborhood: scraped.neighborhood,
              country: scraped.country,
              propertyType: scraped.propertyType,
              roomType: scraped.roomType,
              bedrooms: scraped.bedrooms,
              bathrooms: scraped.bathrooms,
              beds: scraped.beds,
              maxGuests: scraped.maxGuests,
              rating: scraped.rating,
              reviewCount: scraped.reviewCount,
              imageUrl: scraped.imageUrl,
            },
            update: {
              url: scraped.url,
              title: scraped.title,
              latitude: scraped.latitude,
              longitude: scraped.longitude,
              city: scraped.city,
              neighborhood: scraped.neighborhood,
              country: scraped.country,
              propertyType: scraped.propertyType,
              roomType: scraped.roomType,
              bedrooms: scraped.bedrooms,
              bathrooms: scraped.bathrooms,
              beds: scraped.beds,
              maxGuests: scraped.maxGuests,
              rating: scraped.rating,
              reviewCount: scraped.reviewCount,
              imageUrl: scraped.imageUrl,
            },
          })

          const snapshot = await tx.snapshot.create({
            data: {
              listingId: listing.id,
              observedAt,
            },
          })

          if (scraped.calendarBlocks.length > 0) {
            await tx.calendarBlock.createMany({
              data: scraped.calendarBlocks.map((b) => ({
                listingId: listing.id,
                snapshotId: snapshot.id,
                startDate: b.startDate,
                endDate: b.endDate,
                available: b.available,
                price: b.price,
              })),
            })
          }
        })

        appendJobLog(
          job.id,
          `Saved ${target.airbnbId} — ${scraped.title} (${scraped.calendarBlocks.length} calendar blocks, ${pricedBlocks} priced)`,
        )
        results.push({ airbnbId: target.airbnbId, ok: true })
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e)
        appendJobLog(job.id, `Failed ${target.airbnbId}: ${message}`, 'error')
        results.push({
          airbnbId: target.airbnbId,
          ok: false,
          message,
        })
      }
    }

    const okCount = results.filter((r) => r.ok).length
    const failCount = results.length - okCount
    appendJobLog(
      job.id,
      `Finished — ${okCount} succeeded, ${failCount} failed`,
      failCount > 0 ? 'error' : 'info',
    )

    return {
      dryRun,
      targetCount: targets.length,
      results,
    }
  }
}
