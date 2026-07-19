import { prisma } from '../db'
import type { ScrapedListing } from '../scraper'

export async function persistScrapedListing(args: {
  scraped: ScrapedListing
  discoveredNearby?: boolean
}) {
  const observedAt = new Date()

  return prisma.$transaction(async (tx) => {
    const listing = await tx.listing.upsert({
      where: { airbnbId: args.scraped.airbnbId },
      create: {
        airbnbId: args.scraped.airbnbId,
        url: args.scraped.url,
        title: args.scraped.title,
        latitude: args.scraped.latitude,
        longitude: args.scraped.longitude,
        city: args.scraped.city,
        neighborhood: args.scraped.neighborhood,
        country: args.scraped.country,
        propertyType: args.scraped.propertyType,
        roomType: args.scraped.roomType,
        bedrooms: args.scraped.bedrooms,
        bathrooms: args.scraped.bathrooms,
        beds: args.scraped.beds,
        maxGuests: args.scraped.maxGuests,
        rating: args.scraped.rating,
        reviewCount: args.scraped.reviewCount,
        imageUrl: args.scraped.imageUrl,
        discoveredNearby: args.discoveredNearby ?? false,
      },
      update: {
        url: args.scraped.url,
        title: args.scraped.title,
        latitude: args.scraped.latitude,
        longitude: args.scraped.longitude,
        city: args.scraped.city,
        neighborhood: args.scraped.neighborhood,
        country: args.scraped.country,
        propertyType: args.scraped.propertyType,
        roomType: args.scraped.roomType,
        bedrooms: args.scraped.bedrooms,
        bathrooms: args.scraped.bathrooms,
        beds: args.scraped.beds,
        maxGuests: args.scraped.maxGuests,
        rating: args.scraped.rating,
        reviewCount: args.scraped.reviewCount,
        imageUrl: args.scraped.imageUrl,
        ...(args.discoveredNearby ? { discoveredNearby: true } : {}),
      },
    })

    const snapshot = await tx.snapshot.create({
      data: {
        listingId: listing.id,
        observedAt,
      },
    })

    if (args.scraped.calendarBlocks.length > 0) {
      await tx.calendarBlock.createMany({
        data: args.scraped.calendarBlocks.map((block) => ({
          listingId: listing.id,
          snapshotId: snapshot.id,
          startDate: block.startDate,
          endDate: block.endDate,
          available: block.available,
          price: block.price,
        })),
      })
    }

    return { listingId: listing.id, snapshotId: snapshot.id }
  })
}
