import type { ScrapedListing } from './index'

export type ListingMetadata = {
  airbnbId: string
  url: string
  title: string
  latitude: number
  longitude: number
  address: string
  city: string | null
  neighborhood: string | null
  country: string | null
  imageUrl: string | null
  rating: number | null
  reviewCount: number | null
  propertyType: string | null
  roomType: string | null
  bedrooms: number | null
  bathrooms: number | null
  beds: number | null
  maxGuests: number | null
}

export async function fetchListingMetadata(
  airbnbId: string,
  sourceUrl?: string,
): Promise<ListingMetadata> {
  const { listingMetadataFromScrape, scrapeAirbnbListingPage } = await import(
    './scrape-listing-page'
  )
  const scraped = await scrapeAirbnbListingPage(airbnbId, sourceUrl)
  return listingMetadataFromScrape(scraped)
}

export async function fetchListingWithCalendar(
  airbnbId: string,
  sourceUrl?: string,
): Promise<ScrapedListing> {
  const { scrapeAirbnbListingPage } = await import('./scrape-listing-page')
  return scrapeAirbnbListingPage(airbnbId, sourceUrl)
}
