import type { ScrapedCalendarBlock, ScrapedListing } from './index'
import { airbnbRoomUrl } from './parse-url'
import { readPageMeta, withListingPage } from './browser'
import {
  collectSharingConfigs,
  collectStayListingData,
  deepCollect,
  extractImageUrl,
  findListingTitles,
  findLocalizedLocations,
  findPublicAddresses,
  firstNumber,
  firstString,
  flattenNiobePayloads,
  humanizeSnakeCase,
  normalizeCountry,
  parseAddress,
  parseAirbnbDocumentTitle,
  parseAirbnbSharingTitle,
  sharingConfigTitle,
} from './extract'

export class ListingScrapeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ListingScrapeError'
  }
}

function dateOnly(d: Date): Date {
  return new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`)
}

function parseCalendarBlocks(payloads: unknown[]): ScrapedCalendarBlock[] {
  const dayMap = new Map<
    string,
    { available: boolean; price: number | null }
  >()

  for (const root of flattenNiobePayloads(payloads)) {
    const calendarMonths = deepCollect(
      root,
      (key) =>
        key === 'calendarMonths' ||
        key === 'days' ||
        key === 'calendarDays' ||
        key === 'availabilityCalendar',
    )

    for (const month of calendarMonths) {
      deepCollect(month, (key, value) => {
        if (key !== 'days' && key !== 'calendarDays') return false
        return Array.isArray(value)
      }).forEach((days) => {
        if (!Array.isArray(days)) return
        for (const day of days) {
          if (typeof day !== 'object' || day === null) continue
          const record = day as Record<string, unknown>
          const date =
            firstString([
              record.calendarDate,
              record.date,
              record.isoDate,
              record.day,
            ]) ?? null
          if (!date) continue
          const available =
            record.available !== false &&
            record.bookable !== false &&
            record.availableForCheckin !== false
          const price = firstNumber([
            record.price,
            record.priceLocal,
            record.nightlyPrice,
            record.rate,
            record.rateAmount,
          ])
          dayMap.set(date.slice(0, 10), {
            available,
            price: available ? price : null,
          })
        }
        return false
      })
    }
  }

  const sorted = [...dayMap.entries()].sort(([a], [b]) => a.localeCompare(b))
  if (sorted.length === 0) return []

  const blocks: ScrapedCalendarBlock[] = []
  let start = sorted[0][0]
  let end = sorted[0][0]
  let state = sorted[0][1]

  const same = (
    a: { available: boolean; price: number | null },
    b: { available: boolean; price: number | null },
  ) => a.available === b.available && a.price === b.price

  for (let i = 1; i < sorted.length; i++) {
    const [date, nextState] = sorted[i]
    const prev = new Date(`${end}T00:00:00.000Z`)
    prev.setUTCDate(prev.getUTCDate() + 1)
    const contiguous = prev.toISOString().slice(0, 10) === date

    if (contiguous && same(state, nextState)) {
      end = date
    } else {
      blocks.push({
        startDate: dateOnly(new Date(`${start}T00:00:00.000Z`)),
        endDate: dateOnly(new Date(`${end}T00:00:00.000Z`)),
        available: state.available,
        price: state.price,
      })
      start = date
      end = date
      state = nextState
    }
  }

  blocks.push({
    startDate: dateOnly(new Date(`${start}T00:00:00.000Z`)),
    endDate: dateOnly(new Date(`${end}T00:00:00.000Z`)),
    available: state.available,
    price: state.price,
  })

  return blocks
}

function extractListingFromPayloads(
  airbnbId: string,
  pageMeta: Awaited<ReturnType<typeof readPageMeta>>,
  payloads: unknown[],
): Omit<ScrapedListing, 'calendarBlocks'> {
  const roots = flattenNiobePayloads(payloads)
  const sharingConfigs = collectSharingConfigs(roots)
  const stayListing = collectStayListingData(roots)[0]
  const sharingTitle =
    firstString(sharingConfigs.map((config) => sharingConfigTitle(config))) ??
    pageMeta.ogTitle
  const sharingParsed = parseAirbnbSharingTitle(sharingTitle ?? '')
  const documentParsed = parseAirbnbDocumentTitle(pageMeta.title ?? '')
  const listingTitles = findListingTitles(roots)
  const localizedLocations = findLocalizedLocations(roots)
  const publicAddresses = findPublicAddresses(roots)

  const title =
    firstString([
      ...listingTitles,
      pageMeta.h1,
      pageMeta.ogDescription,
    ]) ?? `Airbnb listing ${airbnbId}`

  const lat = firstNumber(
    roots.flatMap((root) =>
      deepCollect(
        root,
        (key, value) =>
          key === 'latitude' ||
          key === 'lat' ||
          (key === 'coordinate' && isCoordinate(value)),
      ).flatMap((value) => coordinateValues(value)),
    ),
  )
  const lng = firstNumber(
    roots.flatMap((root) =>
      deepCollect(
        root,
        (key, value) =>
          key === 'longitude' ||
          key === 'lng' ||
          key === 'lngLat' ||
          (key === 'coordinate' && isCoordinate(value)),
      ).flatMap((value) => coordinateValues(value, true)),
    ),
  )

  const parsedPublicAddress = publicAddresses
    .map((address) => parseAddress(address))
    .find((address) => address.city || address.country)

  const city =
    firstString([
      typeof stayListing?.city === 'string' ? stayListing.city : null,
      sharingParsed.city,
      documentParsed.city,
      ...localizedLocations,
      parsedPublicAddress?.city,
    ]) ?? ''

  const country =
    normalizeCountry(
      firstString([
        documentParsed.country,
        typeof stayListing?.country === 'string' ? stayListing.country : null,
        parsedPublicAddress?.country,
      ]),
    ) ?? ''

  const neighborhood =
    firstString([
      parsedPublicAddress?.neighborhood,
      typeof stayListing?.state === 'string' ? stayListing.state : null,
      documentParsed.region,
    ]) ?? ''

  const imageUrl =
    extractImageUrl(
      roots.flatMap((root) =>
        deepCollect(
          root,
          (key) =>
            key === 'pictureUrl' ||
            key === 'thumbnailUrl' ||
            key === 'photoUrl' ||
            key === 'imageUrl' ||
            key === 'poster' ||
            key === 'picture',
        ),
      ),
    ) ??
    firstString(
      sharingConfigs.map((config) =>
        typeof config.imageUrl === 'string' ? config.imageUrl : null,
      ),
    ) ??
    (pageMeta.ogImage &&
    !pageMeta.ogImage.includes('fe7217ff-0b24-438d-880d-b94722c75bf5')
      ? pageMeta.ogImage
      : null) ??
    null

  const rating =
    sharingParsed.rating ??
    firstNumber(
      roots.flatMap((root) =>
        deepCollect(root, (key) => key === 'guestSatisfactionOverall'),
      ),
    ) ??
    null

  const reviewCount =
    firstNumber(
      sharingConfigs.map((config) => config.reviewCount).concat(
        roots.flatMap((root) =>
          deepCollect(
            root,
            (key) => key === 'reviewsCount' || key === 'reviewCount',
          ),
        ),
      ),
    ) ?? null

  const propertyType =
    firstString([
      ...sharingConfigs.map((config) =>
        typeof config.propertyType === 'string' ? config.propertyType : null,
      ),
      typeof stayListing?.propertyType === 'string'
        ? humanizeSnakeCase(stayListing.propertyType)
        : null,
    ]) ?? null

  const roomType =
    firstString([
      typeof stayListing?.roomType === 'string'
        ? humanizeSnakeCase(stayListing.roomType)
        : null,
    ]) ?? null

  const bedrooms = sharingParsed.bedrooms
  const bathrooms = sharingParsed.bathrooms
  const beds = sharingParsed.beds
  const maxGuests =
    firstNumber(
      sharingConfigs
        .map((config) => config.personCapacity)
        .concat(
          roots.flatMap((root) =>
            deepCollect(
              root,
              (key) => key === 'personCapacity' || key === 'maxGuestCapacity',
            ),
          ),
        ),
    ) ?? null

  if (lat == null || lng == null) {
    throw new ListingScrapeError(
      'Could not extract listing coordinates from Airbnb. The listing may be private, removed, or blocked by Airbnb bot detection.',
    )
  }

  if (!imageUrl) {
    throw new ListingScrapeError(
      'Could not extract listing thumbnail from Airbnb.',
    )
  }

  return {
    airbnbId,
    url: pageMeta.canonical ?? airbnbRoomUrl(airbnbId),
    title,
    latitude: lat,
    longitude: lng,
    city,
    neighborhood,
    country,
    propertyType: propertyType ?? 'Unknown',
    roomType: roomType ?? 'Unknown',
    bedrooms: bedrooms ?? 0,
    bathrooms: bathrooms ?? 0,
    beds: beds ?? 0,
    maxGuests: maxGuests ?? 0,
    rating: rating ?? 0,
    reviewCount: reviewCount ?? 0,
    imageUrl,
  }
}

function isCoordinate(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('latitude' in value || 'lat' in value || 'lng' in value || 'longitude' in value)
  )
}

function coordinateValues(value: unknown, preferLng = false): unknown[] {
  if (typeof value !== 'object' || value === null) return []
  const record = value as Record<string, unknown>
  if (preferLng) {
    return [record.longitude, record.lng, record.lngLat]
  }
  return [record.latitude, record.lat, record.lngLat]
}

export async function scrapeAirbnbListingPage(
  airbnbId: string,
  sourceUrl?: string,
): Promise<ScrapedListing> {
  if (process.env.SCRAPER_MOCK === 'true') {
    const { scrapeListingMock } = await import('./index')
    return scrapeListingMock(airbnbId)
  }

  const url = sourceUrl?.trim() || airbnbRoomUrl(airbnbId)

  return withListingPage(url, async (page, payloads) => {
    const pageMeta = await readPageMeta(page)
    const blocked = payloads.some((payload) =>
      JSON.stringify(payload).includes('PERMISSION_DENIED'),
    )

    if (
      blocked &&
      pageMeta.h1 === 'Oops!' &&
      (!pageMeta.ogTitle ||
        pageMeta.ogTitle.startsWith('Airbnb: Vacation Rentals'))
    ) {
      throw new ListingScrapeError(
        'Airbnb blocked the scrape for this listing. Set AIRBNB_COOKIE in .env with a logged-in browser cookie, or retry later.',
      )
    }

    const listing = extractListingFromPayloads(airbnbId, pageMeta, payloads)
    const calendarBlocks = parseCalendarBlocks(payloads)
    return { ...listing, calendarBlocks }
  })
}

export function listingMetadataFromScrape(
  scraped: Omit<ScrapedListing, 'calendarBlocks'>,
) {
  const address = [scraped.neighborhood, scraped.city, scraped.country]
    .filter(Boolean)
    .join(', ')

  const orNull = (value: string) => (value.trim() ? value : null)

  return {
    airbnbId: scraped.airbnbId,
    url: scraped.url,
    title: scraped.title,
    latitude: scraped.latitude,
    longitude: scraped.longitude,
    address,
    city: orNull(scraped.city),
    neighborhood: orNull(scraped.neighborhood),
    country: orNull(scraped.country),
    imageUrl: scraped.imageUrl,
    rating: scraped.rating,
    reviewCount: scraped.reviewCount,
    propertyType: orNull(scraped.propertyType),
    roomType: orNull(scraped.roomType),
    bedrooms: scraped.bedrooms,
    bathrooms: scraped.bathrooms,
    beds: scraped.beds,
    maxGuests: scraped.maxGuests,
  }
}
