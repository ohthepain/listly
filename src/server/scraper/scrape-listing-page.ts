import type { ScrapeOptions, ScrapedListing } from './index'
import { airbnbRoomUrl } from './parse-url'
import { readPageMeta, withListingPage } from './browser'
import type { PageMeta } from './browser-page.mjs'
import { buildCalendarBlocks } from './calendar-pricing'
import {
  collectSharingConfigs,
  collectStayListingData,
  deepCollect,
  extractImageUrl,
  findListingTitles,
  findLocalizedLocations,
  findNeighborhoodLabels,
  findPublicAddressValues,
  firstNumber,
  firstString,
  flattenNiobePayloads,
  humanizeSnakeCase,
  isPlausibleNeighborhood,
  normalizeCountry,
  parseAddress,
  parseAirbnbDocumentTitle,
  parseAirbnbSharingTitle,
  sharingConfigTitle,
  extractLocalizedString,
} from './extract'

export class ListingScrapeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ListingScrapeError'
  }
}

function extractListingFromPayloads(
  airbnbId: string,
  pageMeta: PageMeta,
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
  const neighborhoodLabels = findNeighborhoodLabels(roots)
  const parsedAddresses = findPublicAddressValues(roots).map((address) =>
    parseAddress(address),
  )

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

  const parsedPublicAddress = parsedAddresses.find(
    (address) => address.neighborhood || address.city || address.country,
  )

  const city =
    firstString([
      typeof stayListing?.city === 'string' ? stayListing.city : null,
      documentParsed.city,
      ...localizedLocations.map((location) => parseAddress(location).city),
      parsedPublicAddress?.city,
      sharingParsed.city,
    ]) ?? ''

  const country =
    normalizeCountry(
      firstString([
        documentParsed.country,
        typeof stayListing?.country === 'string' ? stayListing.country : null,
        parsedPublicAddress?.country,
      ]),
    ) ?? ''

  const sharingNeighborhood =
    sharingParsed.city &&
    city &&
    sharingParsed.city.toLowerCase() !== city.toLowerCase() &&
    isPlausibleNeighborhood(sharingParsed.city)
      ? sharingParsed.city
      : null

  const stayListingNeighborhood = firstString([
    typeof stayListing?.neighborhood === 'string'
      ? stayListing.neighborhood
      : null,
    extractLocalizedString(stayListing?.neighborhood),
  ])

  const neighborhood =
    firstString([
      ...neighborhoodLabels,
      parsedPublicAddress?.neighborhood,
      ...parsedAddresses.map((address) => address.neighborhood),
      ...localizedLocations.map((location) => parseAddress(location).neighborhood),
      stayListingNeighborhood,
      sharingNeighborhood,
    ].filter((value): value is string => isPlausibleNeighborhood(value))) ?? ''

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
  options?: ScrapeOptions,
): Promise<ScrapedListing> {
  if (process.env.SCRAPER_MOCK === 'true') {
    const { scrapeListingMock } = await import('./index')
    return scrapeListingMock(airbnbId)
  }

  const url = sourceUrl?.trim() || airbnbRoomUrl(airbnbId)

  return withListingPage(
    url,
    async (page, payloads) => {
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
      const calendarBlocks = await buildCalendarBlocks(
        payloads,
        page,
        airbnbId,
        options?.onLog,
      )
      const pricedBlocks = calendarBlocks.filter(
        (block) => block.available && block.price != null,
      ).length
      options?.onLog?.(
        `Calendar blocks: ${calendarBlocks.length} total, ${pricedBlocks} with prices`,
      )
      return { ...listing, calendarBlocks }
    },
    airbnbId,
  )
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
