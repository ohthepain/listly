import { Hono } from 'hono'
import type { Prisma } from '../../../generated/prisma/client'
import { prisma } from '../db'

export const adminDbRoutes = new Hono()

const MAX_LIMIT = 200
const DEFAULT_LIMIT = 50

export type AdminPlaceKind = 'home' | 'room' | 'hotel'

const PLACE_KIND_MATCHERS: Record<
  AdminPlaceKind,
  Prisma.ListingWhereInput[]
> = {
  home: [
    { propertyType: { contains: 'home', mode: 'insensitive' } },
    { propertyType: { contains: 'house', mode: 'insensitive' } },
    { propertyType: { contains: 'apartment', mode: 'insensitive' } },
    { propertyType: { contains: 'condo', mode: 'insensitive' } },
    { propertyType: { contains: 'villa', mode: 'insensitive' } },
    { propertyType: { contains: 'cabin', mode: 'insensitive' } },
    { roomType: { contains: 'entire', mode: 'insensitive' } },
  ],
  room: [
    { roomType: { contains: 'private room', mode: 'insensitive' } },
    { roomType: { contains: 'shared room', mode: 'insensitive' } },
    { roomType: { contains: 'private', mode: 'insensitive' } },
    { roomType: { contains: 'shared', mode: 'insensitive' } },
  ],
  hotel: [
    { propertyType: { contains: 'hotel', mode: 'insensitive' } },
    { propertyType: { contains: 'boutique', mode: 'insensitive' } },
    { roomType: { contains: 'hotel', mode: 'insensitive' } },
  ],
}

function parseLimit(raw: string | undefined): number {
  const n = Number(raw ?? DEFAULT_LIMIT)
  if (!Number.isFinite(n) || n < 1) return DEFAULT_LIMIT
  return Math.min(Math.floor(n), MAX_LIMIT)
}

function parseOffset(raw: string | undefined): number {
  const n = Number(raw ?? 0)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.floor(n)
}

function parseOptionalInt(raw: string | undefined): number | undefined {
  if (raw == null || raw.trim() === '') return undefined
  const n = Number(raw)
  return Number.isFinite(n) ? Math.floor(n) : undefined
}

function parseOptionalFloat(raw: string | undefined): number | undefined {
  if (raw == null || raw.trim() === '') return undefined
  const n = Number(raw)
  return Number.isFinite(n) ? n : undefined
}

function parseOptionalBool(raw: string | undefined): boolean | undefined {
  if (raw == null || raw.trim() === '') return undefined
  if (raw === 'true' || raw === '1') return true
  if (raw === 'false' || raw === '0') return false
  return undefined
}

function parseLocationFilter(value: string | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed || trimmed === 'all') return null
  return trimmed
}

function parsePlaceKinds(raw: string | undefined): AdminPlaceKind[] {
  if (!raw?.trim()) return []
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((part): part is AdminPlaceKind =>
      part === 'home' || part === 'room' || part === 'hotel',
    )
}

function decimalToNumber(value: unknown): number | null {
  if (value == null) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function serializeUser(user: {
  id: string
  name: string
  email: string
  emailVerified: boolean
  image: string | null
  createdAt: Date
  updatedAt: Date
  _count: { portfolioListings: number }
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    image: user.image,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    portfolioListingCount: user._count.portfolioListings,
  }
}

adminDbRoutes.get('/users', async (c) => {
  const q = c.req.query('q')?.trim() ?? ''
  const limit = parseLimit(c.req.query('limit'))
  const offset = parseOffset(c.req.query('offset'))

  const where: Prisma.UserWhereInput = q
    ? {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
        ],
      }
    : {}

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit,
      include: { _count: { select: { portfolioListings: true } } },
    }),
  ])

  return c.json({
    users: users.map(serializeUser),
    total,
    limit,
    offset,
  })
})

adminDbRoutes.get('/listings/facets', async (c) => {
  const country = parseLocationFilter(c.req.query('country'))
  const city = parseLocationFilter(c.req.query('city'))

  const countries = await prisma.listing.groupBy({
    by: ['country'],
    where: { country: { not: null } },
    orderBy: { country: 'asc' },
  })

  const cityWhere: Prisma.ListingWhereInput = {
    city: { not: null },
    ...(country ? { country: { equals: country, mode: 'insensitive' } } : {}),
  }

  const cities = country
    ? await prisma.listing.groupBy({
        by: ['city'],
        where: cityWhere,
        orderBy: { city: 'asc' },
      })
    : []

  const neighborhoodWhere: Prisma.ListingWhereInput = {
    neighborhood: { not: null },
    ...(country ? { country: { equals: country, mode: 'insensitive' } } : {}),
    ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
  }

  const neighborhoods =
    country && city
      ? await prisma.listing.groupBy({
          by: ['neighborhood'],
          where: neighborhoodWhere,
          orderBy: { neighborhood: 'asc' },
        })
      : country
        ? await prisma.listing.groupBy({
            by: ['neighborhood'],
            where: {
              neighborhood: { not: null },
              country: { equals: country, mode: 'insensitive' },
            },
            orderBy: { neighborhood: 'asc' },
          })
        : []

  return c.json({
    countries: countries
      .map((row) => row.country)
      .filter((value): value is string => value != null),
    cities: cities
      .map((row) => row.city)
      .filter((value): value is string => value != null),
    neighborhoods: neighborhoods
      .map((row) => row.neighborhood)
      .filter((value): value is string => value != null),
  })
})

function buildListingWhere(c: {
  req: { query: (key: string) => string | undefined }
}): Prisma.ListingWhereInput {
  const q = c.req.query('q')?.trim() ?? ''
  const city = parseLocationFilter(c.req.query('city'))
  const neighborhood = parseLocationFilter(c.req.query('neighborhood'))
  const country = parseLocationFilter(c.req.query('country'))
  const placeKinds = parsePlaceKinds(c.req.query('placeKinds'))
  const airbnbId = c.req.query('airbnbId')?.trim()
  const portfolioUserId = c.req.query('portfolioUserId')?.trim()

  const bedroomsMin = parseOptionalInt(c.req.query('bedroomsMin'))
  const bedroomsMax = parseOptionalInt(c.req.query('bedroomsMax'))
  const bedsMin = parseOptionalInt(c.req.query('bedsMin'))
  const bedsMax = parseOptionalInt(c.req.query('bedsMax'))
  const bathroomsMin = parseOptionalFloat(c.req.query('bathroomsMin'))
  const bathroomsMax = parseOptionalFloat(c.req.query('bathroomsMax'))
  const maxGuestsMin = parseOptionalInt(c.req.query('maxGuestsMin'))
  const maxGuestsMax = parseOptionalInt(c.req.query('maxGuestsMax'))
  const ratingMin = parseOptionalFloat(c.req.query('ratingMin'))
  const ratingMax = parseOptionalFloat(c.req.query('ratingMax'))
  const active = parseOptionalBool(c.req.query('active'))

  const and: Prisma.ListingWhereInput[] = []

  if (portfolioUserId) {
    and.push({
      portfolioListings: { some: { userId: portfolioUserId } },
    })
  }

  if (q) {
    and.push({
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
        { neighborhood: { contains: q, mode: 'insensitive' } },
        { country: { contains: q, mode: 'insensitive' } },
        { propertyType: { contains: q, mode: 'insensitive' } },
        { roomType: { contains: q, mode: 'insensitive' } },
        { airbnbId: { contains: q, mode: 'insensitive' } },
        { url: { contains: q, mode: 'insensitive' } },
      ],
    })
  }

  if (country) and.push({ country: { equals: country, mode: 'insensitive' } })
  if (city) and.push({ city: { equals: city, mode: 'insensitive' } })
  if (neighborhood) {
    and.push({ neighborhood: { equals: neighborhood, mode: 'insensitive' } })
  }

  if (placeKinds.length > 0) {
    and.push({
      OR: placeKinds.map((kind) => ({ OR: PLACE_KIND_MATCHERS[kind] })),
    })
  }

  if (airbnbId) {
    and.push({ airbnbId: { contains: airbnbId, mode: 'insensitive' } })
  }

  if (bedroomsMin != null || bedroomsMax != null) {
    and.push({
      bedrooms: {
        ...(bedroomsMin != null ? { gte: bedroomsMin } : {}),
        ...(bedroomsMax != null ? { lte: bedroomsMax } : {}),
      },
    })
  }
  if (bedsMin != null || bedsMax != null) {
    and.push({
      beds: {
        ...(bedsMin != null ? { gte: bedsMin } : {}),
        ...(bedsMax != null ? { lte: bedsMax } : {}),
      },
    })
  }
  if (bathroomsMin != null || bathroomsMax != null) {
    and.push({
      bathrooms: {
        ...(bathroomsMin != null ? { gte: bathroomsMin } : {}),
        ...(bathroomsMax != null ? { lte: bathroomsMax } : {}),
      },
    })
  }
  if (maxGuestsMin != null || maxGuestsMax != null) {
    and.push({
      maxGuests: {
        ...(maxGuestsMin != null ? { gte: maxGuestsMin } : {}),
        ...(maxGuestsMax != null ? { lte: maxGuestsMax } : {}),
      },
    })
  }
  if (ratingMin != null || ratingMax != null) {
    and.push({
      rating: {
        ...(ratingMin != null ? { gte: ratingMin } : {}),
        ...(ratingMax != null ? { lte: ratingMax } : {}),
      },
    })
  }
  if (active != null) and.push({ active })

  return and.length > 0 ? { AND: and } : {}
}

adminDbRoutes.get('/listings', async (c) => {
  const limit = parseLimit(c.req.query('limit'))
  const offset = parseOffset(c.req.query('offset'))
  const portfolioUserId = c.req.query('portfolioUserId')?.trim() ?? ''
  const where = buildListingWhere(c)

  const [total, listings, portfolioUser] = await Promise.all([
    prisma.listing.count({ where }),
    prisma.listing.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: offset,
      take: limit,
      include: {
        _count: { select: { portfolioListings: true } },
        ...(portfolioUserId
          ? {
              portfolioListings: {
                where: { userId: portfolioUserId },
                select: { nickname: true },
                take: 1,
              },
            }
          : {}),
      },
    }),
    portfolioUserId
      ? prisma.user.findUnique({
          where: { id: portfolioUserId },
          select: { id: true, name: true, email: true },
        })
      : Promise.resolve(null),
  ])

  return c.json({
    listings: listings.map((listing) => ({
      id: listing.id,
      airbnbId: listing.airbnbId,
      title: listing.title,
      url: listing.url,
      latitude: decimalToNumber(listing.latitude),
      longitude: decimalToNumber(listing.longitude),
      city: listing.city,
      neighborhood: listing.neighborhood,
      country: listing.country,
      propertyType: listing.propertyType,
      roomType: listing.roomType,
      bedrooms: listing.bedrooms,
      bathrooms: listing.bathrooms,
      beds: listing.beds,
      maxGuests: listing.maxGuests,
      rating: listing.rating,
      reviewCount: listing.reviewCount,
      imageUrl: listing.imageUrl,
      active: listing.active,
      discoveredNearby: listing.discoveredNearby,
      createdAt: listing.createdAt.toISOString(),
      updatedAt: listing.updatedAt.toISOString(),
      portfolioListingCount: listing._count.portfolioListings,
      portfolioNickname:
        portfolioUserId &&
        Array.isArray(
          (listing as { portfolioListings?: { nickname: string | null }[] })
            .portfolioListings,
        )
          ? ((listing as { portfolioListings: { nickname: string | null }[] })
              .portfolioListings[0]?.nickname ?? null)
          : null,
    })),
    total,
    limit,
    offset,
    portfolioUser: portfolioUser
      ? {
          id: portfolioUser.id,
          name: portfolioUser.name,
          email: portfolioUser.email,
        }
      : null,
  })
})
