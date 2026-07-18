export type PageMeta = {
  title: string
  h1: string | null
  ogTitle: string | null
  ogImage: string | null
  ogDescription: string | null
  canonical: string | null
  url: string
}

export function extractNiobePayloads(): unknown[]

export function readPageMeta(): PageMeta

export function fetchAvailabilityCalendar(args: {
  listingId?: string
  airbnbId?: string
  queryHash?: string
}): Promise<unknown | null>

export function fetchBookItQuote(args: {
  listingId: string
  checkIn: string
  checkOut: string
  queryHash?: string
}): Promise<unknown | null>

declare global {
  var __listlyGraphqlHashes: Record<string, string> | undefined
}
