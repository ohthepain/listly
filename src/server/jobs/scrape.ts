import { prisma } from '../db'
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

    const results: Array<{ airbnbId: string; ok: boolean; message?: string }> =
      []

    for (const target of targets) {
      try {
        const scraped = await scrapeListing(
          target.airbnbId,
          target.url ?? undefined,
        )
        if (dryRun) {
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

        results.push({ airbnbId: target.airbnbId, ok: true })
      } catch (e) {
        results.push({
          airbnbId: target.airbnbId,
          ok: false,
          message: e instanceof Error ? e.message : String(e),
        })
      }
    }

    return {
      dryRun,
      targetCount: targets.length,
      results,
    }
  }
}
