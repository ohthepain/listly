import { Hono } from 'hono'
import { prisma } from '../db'
import { enqueueDiscoverNearby, enqueueScrapeListing } from '../jobs/queue'
import { ensureScrapeTarget } from '../listings/upsert'
import { listingToSummary } from '../listings/summary'
import { getSessionUserId } from '../session'
import type { CompStatus, ListingDetail, SnapshotSummary } from '../../types/api'
import {
  buildTimeline,
  parseDateOnly,
  toDateBlock,
  toDateOnlyString,
} from '../timeline'

export const listingsCollectionRoutes = new Hono()
export const listingDetailRoutes = new Hono()

async function latestSnapshotForListing(listingId: string) {
  return prisma.snapshot.findFirst({
    where: { listingId },
    orderBy: { observedAt: 'desc' },
    include: { calendarBlocks: true },
  })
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

  const userId = await getSessionUserId(c.req.raw.headers)
  const portfolioListingIds = userId
    ? new Set(
        (
          await prisma.portfolioListing.findMany({
            where: { userId },
            select: { listingId: true },
          })
        ).map((row) => row.listingId),
      )
    : null

  const listingsInBounds = await prisma.listing.findMany({
    where: {
      active: true,
      latitude: { gte: south, lte: north },
      longitude: { gte: west, lte: east },
      ...(portfolioListingIds
        ? {
            OR: [
              { id: { in: [...portfolioListingIds] } },
              { discoveredNearby: true },
            ],
          }
        : {}),
    },
    orderBy: { title: 'asc' },
  })

  const tonight = new Date()
  const listings = await Promise.all(
    listingsInBounds.map((listing) =>
      listingToSummary(listing, {
        tonight,
        portfolioListingIds: portfolioListingIds ?? undefined,
      }),
    ),
  )

  return c.json({ listings })
})

listingDetailRoutes.get('/:id', async (c) => {
  const id = c.req.param('id')
  const listing = await prisma.listing.findUnique({ where: { id } })
  if (!listing) return c.notFound()

  const userId = await getSessionUserId(c.req.raw.headers)
  const portfolioListingIds = userId
    ? new Set(
        (
          await prisma.portfolioListing.findMany({
            where: { userId },
            select: { listingId: true },
          })
        ).map((row) => row.listingId),
      )
    : undefined

  const snap = await latestSnapshotForListing(id)
  const summary = await listingToSummary(listing, { portfolioListingIds })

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

listingDetailRoutes.post('/:id/discover-nearby', async (c) => {
  const id = c.req.param('id')
  const userId = await getSessionUserId(c.req.raw.headers)
  if (!userId) return c.text('Unauthorized', 401)

  const inPortfolio = await prisma.portfolioListing.findFirst({
    where: { userId, listingId: id },
  })
  if (!inPortfolio) {
    return c.text('Listing must be in your portfolio', 403)
  }

  const listing = await prisma.listing.findUnique({ where: { id } })
  if (!listing) return c.notFound()
  if (listing.latitude == null || listing.longitude == null) {
    return c.text('Listing is missing coordinates', 400)
  }

  const body = await c.req.json().catch(() => ({}))
  const radiusKm =
    typeof body === 'object' &&
    body !== null &&
    typeof (body as Record<string, unknown>).radiusKm === 'number'
      ? (body as { radiusKm: number }).radiusKm
      : undefined

  const jobId = await enqueueDiscoverNearby({
    seedListingId: id,
    radiusKm,
  })

  return c.json({ ok: true, jobId, queued: true }, 202)
})

const COMP_STATUSES = new Set<CompStatus>(['comp', 'not_comp', 'unknown'])

async function compStatusesForListing(
  userId: string,
  compListingId: string,
): Promise<Record<string, CompStatus>> {
  const portfolioItems = await prisma.portfolioListing.findMany({
    where: { userId },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  })

  const rows = await prisma.portfolioComp.findMany({
    where: {
      compListingId,
      portfolioListingId: { in: portfolioItems.map((item) => item.id) },
    },
    select: { portfolioListingId: true, status: true },
  })

  const byPortfolioId = new Map(
    rows.map((row) => [
      row.portfolioListingId,
      row.status === 'COMP' ? ('comp' as const) : ('not_comp' as const),
    ]),
  )

  return Object.fromEntries(
    portfolioItems.map((item) => [item.id, byPortfolioId.get(item.id) ?? 'unknown']),
  )
}

listingDetailRoutes.get('/:id/comp-status', async (c) => {
  const id = c.req.param('id')
  const userId = await getSessionUserId(c.req.raw.headers)
  if (!userId) return c.text('Unauthorized', 401)

  const listing = await prisma.listing.findUnique({ where: { id } })
  if (!listing) return c.notFound()

  const statuses = await compStatusesForListing(userId, id)
  return c.json({ statuses })
})

listingDetailRoutes.put('/:id/comp-status', async (c) => {
  const id = c.req.param('id')
  const userId = await getSessionUserId(c.req.raw.headers)
  if (!userId) return c.text('Unauthorized', 401)

  const listing = await prisma.listing.findUnique({ where: { id } })
  if (!listing) return c.notFound()

  const body = await c.req.json().catch(() => null)
  if (
    !body ||
    typeof body !== 'object' ||
    typeof (body as Record<string, unknown>).portfolioListingId !== 'string' ||
    typeof (body as Record<string, unknown>).status !== 'string'
  ) {
    return c.text('portfolioListingId and status are required', 400)
  }

  const { portfolioListingId, status } = body as {
    portfolioListingId: string
    status: CompStatus
  }

  if (!COMP_STATUSES.has(status)) {
    return c.text('Invalid status', 400)
  }

  const portfolioListing = await prisma.portfolioListing.findFirst({
    where: { id: portfolioListingId, userId },
    select: { id: true, listingId: true },
  })
  if (!portfolioListing) return c.notFound()

  if (portfolioListing.listingId === id) {
    return c.text('A portfolio listing cannot be marked as its own comp', 400)
  }

  if (status === 'unknown') {
    await prisma.portfolioComp.deleteMany({
      where: { portfolioListingId, compListingId: id },
    })
  } else {
    await prisma.portfolioComp.upsert({
      where: {
        portfolioListingId_compListingId: {
          portfolioListingId,
          compListingId: id,
        },
      },
      create: {
        portfolioListingId,
        compListingId: id,
        status: status === 'comp' ? 'COMP' : 'NOT_COMP',
      },
      update: {
        status: status === 'comp' ? 'COMP' : 'NOT_COMP',
      },
    })
  }

  const statuses = await compStatusesForListing(userId, id)
  return c.json({ statuses })
})
