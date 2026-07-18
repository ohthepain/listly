import { Hono } from 'hono'
import { prisma } from '../db'
import { enqueueScrapeListing } from '../jobs/queue'
import { ensureScrapeTarget } from '../listings/upsert'
import type { ListingDetail, ListingSummary, SnapshotSummary } from '../../types/api'
import {
  applyTimelineAt,
  buildTimeline,
  parseDateOnly,
  toDateBlock,
  toDateOnlyString,
  tonightFromBlocks,
} from '../timeline'

export const listingsCollectionRoutes = new Hono()
export const listingDetailRoutes = new Hono()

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

async function listingToSummary(
  listing: Awaited<ReturnType<typeof prisma.listing.findMany>>[number],
  tonight = new Date(),
): Promise<ListingSummary> {
  const snap = await latestSnapshotForListing(listing.id)
  let priceTonight: number | null = null
  let availableTonight: boolean | null = null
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
    const tonightState = tonightFromBlocks(
      applyTimelineAt({ timeline, asOf: snap.observedAt }),
      tonight,
    )
    priceTonight = tonightState.price
    availableTonight = tonightState.available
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
  }
}

listingsCollectionRoutes.get('/', async (c) => {
  const listings = await prisma.listing.findMany({
    where: { active: true },
    orderBy: { title: 'asc' },
  })
  const summaries = await Promise.all(listings.map((l) => listingToSummary(l)))
  return c.json({ listings: summaries })
})

listingsCollectionRoutes.get('/in-bounds', async (c) => {
  const north = Number(c.req.query('north'))
  const south = Number(c.req.query('south'))
  const east = Number(c.req.query('east'))
  const west = Number(c.req.query('west'))

  if ([north, south, east, west].some((n) => Number.isNaN(n))) {
    return c.text('north, south, east, west are required', 400)
  }

  const listingsInBounds = await prisma.listing.findMany({
    where: {
      active: true,
      latitude: { gte: south, lte: north },
      longitude: { gte: west, lte: east },
    },
    orderBy: { title: 'asc' },
  })

  const tonight = new Date()
  const listings = await Promise.all(
    listingsInBounds.map((listing) => listingToSummary(listing, tonight)),
  )

  return c.json({ listings })
})

listingDetailRoutes.get('/:id', async (c) => {
  const id = c.req.param('id')
  const listing = await prisma.listing.findUnique({ where: { id } })
  if (!listing) return c.notFound()

  const snap = await latestSnapshotForListing(id)
  const summary = await listingToSummary(listing)

  const detail: ListingDetail = {
    ...summary,
    url: listing.url,
    country: listing.country,
    propertyType: listing.propertyType,
    roomType: listing.roomType,
    bedrooms: listing.bedrooms,
    bathrooms: listing.bathrooms,
    beds: listing.beds,
    maxGuests: listing.maxGuests,
    lastScrapedAt: snap?.observedAt.toISOString() ?? null,
  }

  return c.json({ listing: detail })
})

listingDetailRoutes.get('/:id/snapshots', async (c) => {
  const id = c.req.param('id')
  const listing = await prisma.listing.findUnique({ where: { id } })
  if (!listing) return c.notFound()

  const snapshots = await prisma.snapshot.findMany({
    where: { listingId: id },
    orderBy: { observedAt: 'desc' },
    include: { _count: { select: { calendarBlocks: true } } },
  })

  const payload: SnapshotSummary[] = snapshots.map((s) => ({
    id: s.id,
    observedAt: s.observedAt.toISOString(),
    blockCount: s._count.calendarBlocks,
  }))

  return c.json({ snapshots: payload })
})

listingDetailRoutes.get('/:id/timeline', async (c) => {
  const id = c.req.param('id')
  const startDateRaw = c.req.query('startDate') ?? toDateOnlyString(new Date())
  const listing = await prisma.listing.findUnique({ where: { id } })
  if (!listing) return c.notFound()

  let startDate: Date
  try {
    startDate = parseDateOnly(startDateRaw)
  } catch {
    return c.text('Invalid startDate', 400)
  }

  const snapshots = await prisma.snapshot.findMany({
    where: { listingId: id },
    orderBy: { observedAt: 'asc' },
    include: { calendarBlocks: true },
  })

  const timeline = buildTimeline({
    startDate,
    snapshots: snapshots.map((s) => ({
      observedAt: s.observedAt,
      blocks: s.calendarBlocks.map(toDateBlock),
    })),
  })

  return c.json({ timeline })
})

listingDetailRoutes.post('/:id/scrape', async (c) => {
  const id = c.req.param('id')
  const listing = await prisma.listing.findUnique({ where: { id } })
  if (!listing) return c.notFound()
  if (!listing.airbnbId) {
    return c.text('Listing has no Airbnb id', 400)
  }

  await ensureScrapeTarget(
    listing.airbnbId,
    listing.url ?? `https://www.airbnb.com/rooms/${listing.airbnbId}`,
  )
  const jobId = await enqueueScrapeListing(listing.airbnbId)
  return c.json({ ok: true, jobId, queued: true }, 202)
})
