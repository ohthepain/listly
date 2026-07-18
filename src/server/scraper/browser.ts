import type { Browser, BrowserContext, Page } from 'playwright'
import { chromium } from 'playwright'
import type { PageMeta } from './browser-page.mjs'
import {
  extractNiobePayloads,
  readPageMeta as readPageMetaInPage,
} from './browser-page.mjs'
import {
  fetchAvailabilityCalendarPayload,
  triggerCalendarLoad,
} from './calendar-api'

let browserPromise: Promise<Browser> | null = null

export async function getScraperBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium.launch({
      headless: process.env.SCRAPER_HEADED === 'true' ? false : true,
      args: ['--disable-blink-features=AutomationControlled'],
    })
  }
  return browserPromise
}

export async function createScraperContext(
  browser: Browser,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    userAgent:
      process.env.SCRAPER_USER_AGENT ??
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    locale: process.env.SCRAPER_LOCALE ?? 'en-US',
    timezoneId: process.env.SCRAPER_TIMEZONE ?? 'America/Los_Angeles',
    extraHTTPHeaders: {
      'Accept-Language': 'en-US,en;q=0.9',
    },
  })

  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', {
      get: () => undefined,
    })
  })

  const cookieHeader = process.env.AIRBNB_COOKIE?.trim()
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map((part) => {
      const [name, ...rest] = part.trim().split('=')
      return {
        name: name ?? '',
        value: rest.join('='),
        domain: '.airbnb.com',
        path: '/',
      }
    })
    await context.addCookies(cookies.filter((c) => c.name))
  }

  return context
}

export async function withListingPage<T>(
  url: string,
  fn: (page: Page, jsonPayloads: unknown[]) => Promise<T>,
  airbnbId?: string,
): Promise<T> {
  const browser = await getScraperBrowser()
  const context = await createScraperContext(browser)
  const page = await context.newPage()
  const jsonPayloads: unknown[] = []
  const graphqlHashes: Record<string, string> = {}

  const rememberGraphqlHash = (url: string) => {
    const match = url.match(/\/api\/v3\/([^/?]+)\/([a-f0-9]{64})/)
    if (match) graphqlHashes[match[1]] = match[2]
  }

  page.on('response', async (response) => {
    rememberGraphqlHash(response.url())
    if (response.status() !== 200) return
    const ct = response.headers()['content-type'] ?? ''
    if (!ct.includes('json')) return
    if (!response.url().includes('airbnb')) return
    try {
      jsonPayloads.push(await response.json())
    } catch {
      // ignore non-json bodies
    }
  })

  try {
    await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: Number(process.env.SCRAPER_TIMEOUT_MS ?? 60_000),
    })
    await page.waitForTimeout(Number(process.env.SCRAPER_WAIT_MS ?? 4_000))

    await page
      .waitForResponse((response) => response.url().includes('StaysPdpBookItQuery'), {
        timeout: 5_000,
      })
      .catch(() => null)

    const niobePayloads = (await page.evaluate(
      extractNiobePayloads,
    )) as unknown[]
    jsonPayloads.push(...niobePayloads)

    await triggerCalendarLoad(page)

    const listingId = airbnbId ?? url.match(/\/rooms\/(\d+)/)?.[1] ?? ''
    if (listingId) {
      const calendarPayload = await fetchAvailabilityCalendarPayload(
        page,
        listingId,
        graphqlHashes.PdpAvailabilityCalendar,
      )
      if (calendarPayload) jsonPayloads.push(calendarPayload)
    }

    await page.evaluate((hashes) => {
      window.__listlyGraphqlHashes = hashes
    }, graphqlHashes)

    return await fn(page, jsonPayloads)
  } finally {
    await context.close()
  }
}

export async function readPageMeta(page: Page): Promise<PageMeta> {
  return page.evaluate(readPageMetaInPage)
}
