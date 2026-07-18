export type ScrapedCalendarBlock = {
  startDate: Date
  endDate: Date
  available: boolean
  price: number | null
}

export type ScrapedListing = {
  airbnbId: string
  url: string
  title: string
  latitude: number
  longitude: number
  city: string
  neighborhood: string
  country: string
  propertyType: string
  roomType: string
  bedrooms: number
  bathrooms: number
  beds: number
  maxGuests: number
  rating: number
  reviewCount: number
  imageUrl: string
  calendarBlocks: ScrapedCalendarBlock[]
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d)
  out.setUTCDate(out.getUTCDate() + n)
  return out
}

function dateOnly(d: Date): Date {
  return new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`)
}

/** Deterministic mock scraper for development until real Airbnb scraping is wired. */
export function scrapeListingMock(airbnbId: string): ScrapedListing {
  const seed = [...airbnbId].reduce((a, c) => a + c.charCodeAt(0), 0)
  const baseLat = 37.7749 + ((seed % 100) - 50) * 0.002
  const baseLng = -122.4194 + ((seed % 73) - 36) * 0.002
  const basePrice = 120 + (seed % 180)
  const today = dateOnly(new Date())

  const blocks: ScrapedCalendarBlock[] = []
  let cursor = 0
  while (cursor < 120) {
    const len = 2 + ((seed + cursor) % 6)
    const available = (seed + cursor) % 11 !== 0
    const price = available ? basePrice + ((seed + cursor) % 40) - 15 : null
    blocks.push({
      startDate: addDays(today, cursor),
      endDate: addDays(today, cursor + len - 1),
      available,
      price,
    })
    cursor += len
  }

  return {
    airbnbId,
    url: `https://www.airbnb.com/rooms/${airbnbId}`,
    title: `Comp Listing ${airbnbId.slice(-4)}`,
    latitude: baseLat,
    longitude: baseLng,
    city: 'San Francisco',
    neighborhood: ['Mission', 'Noe Valley', 'Hayes Valley', 'SOMA'][seed % 4],
    country: 'United States',
    propertyType: 'Apartment',
    roomType: 'Entire home',
    bedrooms: 1 + (seed % 3),
    bathrooms: 1 + (seed % 2) * 0.5,
    beds: 1 + (seed % 4),
    maxGuests: 2 + (seed % 6),
    rating: 4.5 + (seed % 5) * 0.1,
    reviewCount: 20 + (seed % 200),
    imageUrl: `https://picsum.photos/seed/${airbnbId}/400/300`,
    calendarBlocks: blocks,
  }
}

export type ScrapeOptions = {
  onLog?: (message: string, level?: 'info' | 'error') => void
}

export async function scrapeListing(
  airbnbId: string,
  sourceUrl?: string,
  options?: ScrapeOptions,
): Promise<ScrapedListing> {
  const { scrapeAirbnbListingPage } = await import('./scrape-listing-page')
  return scrapeAirbnbListingPage(airbnbId, sourceUrl, options)
}
