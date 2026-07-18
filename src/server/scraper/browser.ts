import type { Browser, BrowserContext, Page } from 'playwright'
import { chromium } from 'playwright'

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
): Promise<T> {
  const browser = await getScraperBrowser()
  const context = await createScraperContext(browser)
  const page = await context.newPage()
  const jsonPayloads: unknown[] = []

  page.on('response', async (response) => {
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

    const niobePayloads = await page.evaluate(() => {
      const payloads: unknown[] = []
      for (const script of document.querySelectorAll('script')) {
        const text = script.textContent ?? ''
        if (!text.includes('niobeClientData')) continue
        const start = text.indexOf('{')
        if (start < 0) continue
        try {
          payloads.push(JSON.parse(text.slice(start)))
        } catch {
          // ignore malformed script payloads
        }
      }
      return payloads
    })

    jsonPayloads.push(...niobePayloads)
    return await fn(page, jsonPayloads)
  } finally {
    await context.close()
  }
}

export async function readPageMeta(page: Page) {
  return page.evaluate(() => {
    const meta = (prop: string) =>
      document
        .querySelector(`meta[property="${prop}"]`)
        ?.getAttribute('content') ??
      document.querySelector(`meta[name="${prop}"]`)?.getAttribute('content')

    return {
      title: document.title,
      h1: document.querySelector('h1')?.textContent?.trim() ?? null,
      ogTitle: meta('og:title'),
      ogImage: meta('og:image'),
      ogDescription: meta('og:description'),
      canonical:
        document.querySelector('link[rel="canonical"]')?.getAttribute('href') ??
        null,
      url: location.href,
    }
  })
}
