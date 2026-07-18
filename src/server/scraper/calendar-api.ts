import type { Page } from 'playwright'
import {
  fetchAvailabilityCalendar as fetchAvailabilityCalendarInPage,
  fetchBookItQuote as fetchBookItQuoteInPage,
} from './browser-page.mjs'

function isListlyScrapeError(payload: unknown): boolean {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    '__listlyScrapeError' in payload
  )
}

export async function fetchAvailabilityCalendarPayload(
  page: Page,
  airbnbId: string,
  queryHash?: string,
): Promise<unknown | null> {
  const payload = await page.evaluate(fetchAvailabilityCalendarInPage, {
    listingId: airbnbId,
    queryHash,
  })
  return isListlyScrapeError(payload) ? null : payload
}

export async function fetchBookItQuotePayload(
  page: Page,
  args: { listingId: string; checkIn: string; checkOut: string },
  queryHash?: string,
): Promise<unknown | null> {
  const hash =
    queryHash ??
    (await page.evaluate(
      () => globalThis.__listlyGraphqlHashes?.StaysPdpBookItQuery,
    ))

  const payload = await page.evaluate(fetchBookItQuoteInPage, {
    ...args,
    queryHash: hash,
  })
  return payload
}

export function describeListlyScrapeError(payload: unknown): string | null {
  if (!isListlyScrapeError(payload)) return null
  const err = payload as Record<string, unknown>
  if (err.message === 'hash not found') {
    return 'hash not found'
  }
  if (typeof err.status === 'number') {
    const hash =
      typeof err.hash === 'string' ? `${err.hash.slice(0, 8)}…` : 'unknown'
    return `HTTP ${err.status} (hash ${hash})`
  }
  return typeof err.message === 'string' ? err.message : 'request failed'
}

export async function getCapturedGraphqlHashes(
  page: Page,
): Promise<Record<string, string>> {
  return page.evaluate(() => globalThis.__listlyGraphqlHashes ?? {})
}

export async function triggerCalendarLoad(page: Page): Promise<void> {
  const calendarResponse = page
    .waitForResponse(
      (response) =>
        response.status() === 200 &&
        response.url().includes('PdpAvailabilityCalendar'),
      { timeout: Number(process.env.SCRAPER_CALENDAR_WAIT_MS ?? 15_000) },
    )
    .catch(() => null)

  try {
    await page
      .locator('[data-section-id="BOOK_IT_SIDEBAR"]')
      .scrollIntoViewIfNeeded({ timeout: 5_000 })
  } catch {
    // booking sidebar may not render when Airbnb blocks the page
  }

  for (const selector of [
    '[data-testid="book-it-default"] [data-testid="change-dates-checkIn"]',
    '[data-testid="book-it-default"] [data-testid="change-dates-checkOut"]',
    '[data-testid="pdp-book-it-calendar"]',
    '[data-testid="book-it-default"] button',
  ]) {
    try {
      const target = page.locator(selector).first()
      if ((await target.count()) === 0) continue
      await target.click({ timeout: 3_000 })
      break
    } catch {
      // try the next selector
    }
  }

  await calendarResponse
}
