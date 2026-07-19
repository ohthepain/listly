import { Hono } from 'hono'
import type { Listing, PortfolioListing } from '../../../generated/prisma/client'
import { prisma } from '../db'
import { enqueueScrapeListing } from '../jobs/queue'
import {
  ensureScrapeTarget,
  formatListingAddress,
  persistListingSnapshot,
  upsertListingFromMetadata,
} from '../listings/upsert'
import { summariesForListingIds } from '../listings/summary'
import { requireSessionUserId } from '../session'
import { fetchListingWithCalendar } from '../scraper/metadata'
import { parseAirbnbRoomId } from '../scraper/parse-url'
import { ListingScrapeError, listingMetadataFromScrape } from '../scraper/scrape-listing-page'

export const portfolioRoutes = new Hono()

function decimalToNumber(value: unknown): number | null {
  if (value == null) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function toPortfolioItem(row: PortfolioListing & { listing: Listing }) {
  const listing = row.listing
  return {
    id: row.id,
    nickname: row.nickname,
    createdAt: row.createdAt.toISOString(),
    listing: {
      id: listing.id,
      airbnbId: listing.airbnbId,
      title: listing.title,
      url: listing.url,
      latitude: decimalToNumber(listing.latitude),
      longitude: decimalToNumber(listing.longitude),
      address: formatListingAddress(listing),
      city: listing.city,
      neighborhood: listing.neighborhood,
      imageUrl: listing.imageUrl,
      rating: listing.rating,
      reviewCount: listing.reviewCount,
    },
  }
}

portfolioRoutes.get('/', async (c) => {
  const userId = await requireSessionUserId(c.req.raw.headers)
  if (userId instanceof Response) return userId

  const items = await prisma.portfolioListing.findMany({
    where: { userId },
    include: { listing: true },
    orderBy: { createdAt: 'asc' },
  })

  return c.json({ portfolio: items.map(toPortfolioItem) })
})

portfolioRoutes.get('/:id/comps', async (c) => {
  const userId = await requireSessionUserId(c.req.raw.headers)
  if (userId instanceof Response) return userId

  const id = c.req.param('id')
  const portfolioListing = await prisma.portfolioListing.findFirst({
    where: { id, userId },
    select: { id: true, listingId: true },
  })
  if (!portfolioListing) return c.notFound()

  const compRows = await prisma.portfolioComp.findMany({
    where: {
      portfolioListingId: id,
      status: 'COMP',
    },
    select: { compListingId: true },
    orderBy: { updatedAt: 'desc' },
  })

  const portfolioListingIds = new Set(
    (
      await prisma.portfolioListing.findMany({
        where: { userId },
        select: { listingId: true },
      })
    ).map((row) => row.listingId),
  )

  const listingIds = [
    portfolioListing.listingId,
    ...compRows.map((row) => row.compListingId),
  ]

  const listings = await summariesForListingIds(listingIds, {
    portfolioListingIds,
  })

  return c.json({ listings })
})

portfolioRoutes.post('/', async (c) => {
  const userId = await requireSessionUserId(c.req.raw.headers)
  if (userId instanceof Response) return userId

  const body = await c.req.json().catch(() => null)
  if (
    !body ||
    typeof body !== 'object' ||
    typeof (body as Record<string, unknown>).url !== 'string'
  ) {
    return c.text('url is required', 400)
  }

  const url = (body as { url: string }).url.trim()
  const nicknameRaw = (body as { nickname?: unknown }).nickname
  const nickname =
    typeof nicknameRaw === 'string' && nicknameRaw.trim()
      ? nicknameRaw.trim()
      : null

  const airbnbId = parseAirbnbRoomId(url)
  if (!airbnbId) {
    return c.text('Could not parse Airbnb room id from url', 400)
  }

  let scraped
  try {
    scraped = await fetchListingWithCalendar(airbnbId, url)
  } catch (error) {
    const message =
      error instanceof ListingScrapeError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Failed to scrape listing from Airbnb'
    return c.text(message, 502)
  }

  const metadata = listingMetadataFromScrape(scraped)
  const listing = await upsertListingFromMetadata(metadata)
  await ensureScrapeTarget(airbnbId, metadata.url)

  if (scraped.calendarBlocks.length > 0) {
    await persistListingSnapshot({
      listingId: listing.id,
      calendarBlocks: scraped.calendarBlocks,
    })
  } else {
    await enqueueScrapeListing(airbnbId)
  }

  const portfolio = await prisma.portfolioListing.upsert({
    where: {
      userId_listingId: { userId, listingId: listing.id },
    },
    create: {
      userId,
      listingId: listing.id,
      nickname,
    },
    update: {
      ...(nickname != null ? { nickname } : {}),
    },
    include: { listing: true },
  })

  return c.json({ item: toPortfolioItem(portfolio) }, 201)
})

portfolioRoutes.delete('/:id', async (c) => {
  const userId = await requireSessionUserId(c.req.raw.headers)
  if (userId instanceof Response) return userId

  const id = c.req.param('id')
  const existing = await prisma.portfolioListing.findFirst({
    where: { id, userId },
  })
  if (!existing) return c.notFound()

  await prisma.portfolioListing.delete({ where: { id } })
  return c.json({ ok: true })
})
