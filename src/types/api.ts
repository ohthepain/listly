export type DateBlock = {
  id: string
  startDate: string
  endDate: string
  available: boolean
  price: number | null
}

export type TimelineEvent = {
  observedAt: string
  dateBlock: DateBlock
}

export type Timeline = {
  initialState: DateBlock[]
  events: TimelineEvent[]
}

export type ListingSummary = {
  id: string
  airbnbId: string | null
  title: string
  latitude: number | null
  longitude: number | null
  city: string | null
  neighborhood: string | null
  rating: number | null
  reviewCount: number | null
  imageUrl: string | null
  priceTonight: number | null
  availableTonight: boolean | null
  nextAvailablePrice: number | null
  nextAvailableDate: string | null
  propertyType: string | null
  roomType: string | null
  bedrooms: number | null
  bathrooms: number | null
  beds: number | null
  inPortfolio: boolean
  discoveredNearby: boolean
}

export type ListingDetail = ListingSummary & {
  url: string | null
  country: string | null
  maxGuests: number | null
  lastScrapedAt: string | null
}

export type SnapshotSummary = {
  id: string
  observedAt: string
  blockCount: number
}

export type ScrapeStatus = {
  lastCompletedAt: string | null
  lastJobState: string | null
  queuedCount: number
  activeCount: number
  isUpToDate: boolean
}

export type PortfolioListingItem = {
  id: string
  nickname: string | null
  createdAt: string
  listing: {
    id: string
    airbnbId: string | null
    title: string
    url: string | null
    latitude: number | null
    longitude: number | null
    address: string
    city: string | null
    neighborhood: string | null
    imageUrl: string | null
    rating: number | null
    reviewCount: number | null
  }
}

export type CompStatus = 'comp' | 'not_comp' | 'unknown'

export type ListingCompStatuses = Record<string, CompStatus>
