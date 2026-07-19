import { prisma } from '../db'
import type { ListingSummary } from '../../types/api'
import {
  applyTimelineAt,
  buildTimeline,
  nextAvailableFromBlocks,
  parseDateOnly,
  toDateBlock,
  toDateOnlyString,
  tonightFromBlocks,
} from '../timeline'

function decimalToNumber(value: unknown): number | null {
  if (value == null) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

async function latestSnapshotForListing(listingId: string) {
  return prisma.snapshot.findFirst({
    where: { listingId },
    orderBy: { observedAt: 'desc' },
    include: { calendarBlocks: true },
  })
}

export async function listingToSummary(
  listing: Awaited<ReturnType<typeof prisma.listing.findMany>>[number],
  options?: {
    tonight?: Date
    portfolioListingIds?: Set<string>
  },
): Promise<ListingSummary> {
  const tonight = options?.tonight ?? new Date()
  const snap = await latestSnapshotForListing(listing.id)
  let priceTonight: number | null = null
  let availableTonight: boolean | null = null
  let nextAvailablePrice: number | null = null
  let nextAvailableDate: string | null = null
  if (snap) {
    const timeline = buildTimeline({
      startDate: parseDateOnly(toDateOnlyString(tonight)),
      snapshots: [
        {
          observedAt: snap.observedAt,
          blocks: snap.calendarBlocks.map(toDateBlock),
        },
      ],
    })
    const blocks = applyTimelineAt({ timeline, asOf: snap.observedAt })
    const tonightState = tonightFromBlocks(blocks, tonight)
    priceTonight = tonightState.price
    availableTonight = tonightState.available
    if (availableTonight !== true) {
      const next = nextAvailableFromBlocks(blocks, tonight)
      nextAvailablePrice = next.price
      nextAvailableDate = next.date
    }
  }

  return {
    id: listing.id,
    airbnbId: listing.airbnbId,
    title: listing.title,
    latitude: decimalToNumber(listing.latitude),
    longitude: decimalToNumber(listing.longitude),
    city: listing.city,
    neighborhood: listing.neighborhood,
    rating: listing.rating,
    reviewCount: listing.reviewCount,
    imageUrl: listing.imageUrl,
    priceTonight,
    availableTonight,
    nextAvailablePrice,
    nextAvailableDate,
    propertyType: listing.propertyType,
    roomType: listing.roomType,
    bedrooms: listing.bedrooms,
    bathrooms: listing.bathrooms,
    beds: listing.beds,
    inPortfolio: options?.portfolioListingIds?.has(listing.id) ?? false,
    discoveredNearby: listing.discoveredNearby,
  }
}

export async function summariesForListingIds(
  listingIds: string[],
  options?: {
    tonight?: Date
    portfolioListingIds?: Set<string>
  },
): Promise<ListingSummary[]> {
  if (listingIds.length === 0) return []

  const listings = await prisma.listing.findMany({
    where: { id: { in: listingIds }, active: true },
  })

  const byId = new Map(listings.map((listing) => [listing.id, listing]))
  const ordered = listingIds
    .map((id) => byId.get(id))
    .filter((listing): listing is (typeof listings)[number] => listing != null)

  return Promise.all(
    ordered.map((listing) => listingToSummary(listing, options)),
  )
}
