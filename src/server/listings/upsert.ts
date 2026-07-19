import { prisma } from '../db'
import type { ListingMetadata } from '../scraper/metadata'
import type { ScrapedCalendarBlock } from '../scraper'

export async function upsertListingFromMetadata(meta: ListingMetadata) {
  return prisma.listing.upsert({
    where: { airbnbId: meta.airbnbId },
    create: {
      airbnbId: meta.airbnbId,
      url: meta.url,
      title: meta.title,
      latitude: meta.latitude,
      longitude: meta.longitude,
      city: meta.city,
      neighborhood: meta.neighborhood,
      country: meta.country,
      imageUrl: meta.imageUrl,
      rating: meta.rating,
      reviewCount: meta.reviewCount,
      propertyType: meta.propertyType,
      roomType: meta.roomType,
      bedrooms: meta.bedrooms,
      bathrooms: meta.bathrooms,
      beds: meta.beds,
      maxGuests: meta.maxGuests,
    },
    update: {
      url: meta.url,
      title: meta.title,
      latitude: meta.latitude,
      longitude: meta.longitude,
      city: meta.city,
      neighborhood: meta.neighborhood,
      country: meta.country,
      imageUrl: meta.imageUrl,
      rating: meta.rating,
      reviewCount: meta.reviewCount,
      propertyType: meta.propertyType,
      roomType: meta.roomType,
      bedrooms: meta.bedrooms,
      bathrooms: meta.bathrooms,
      beds: meta.beds,
      maxGuests: meta.maxGuests,
    },
  })
}

export async function ensureScrapeTarget(
  airbnbId: string,
  url: string,
  options?: { seedListingId?: string },
) {
  await prisma.scrapeTarget.upsert({
    where: { airbnbId },
    create: {
      airbnbId,
      url,
      enabled: true,
      seedListingId: options?.seedListingId ?? null,
    },
    update: {
      url,
      enabled: true,
      ...(options?.seedListingId
        ? { seedListingId: options.seedListingId }
        : {}),
    },
  })
}

export async function persistListingSnapshot(args: {
  listingId: string
  calendarBlocks: ScrapedCalendarBlock[]
  observedAt?: Date
}) {
  const observedAt = args.observedAt ?? new Date()
  const snapshot = await prisma.snapshot.create({
    data: {
      listingId: args.listingId,
      observedAt,
    },
  })

  if (args.calendarBlocks.length > 0) {
    await prisma.calendarBlock.createMany({
      data: args.calendarBlocks.map((block) => ({
        listingId: args.listingId,
        snapshotId: snapshot.id,
        startDate: block.startDate,
        endDate: block.endDate,
        available: block.available,
        price: block.price,
      })),
    })
  }

  return snapshot
}

export function formatListingAddress(listing: {
  neighborhood: string | null
  city: string | null
  country: string | null
}): string {
  return [listing.neighborhood, listing.city, listing.country]
    .filter(Boolean)
    .join(', ')
}
