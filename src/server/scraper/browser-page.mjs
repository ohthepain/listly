/** Browser-context helpers for Playwright (plain JS — avoids tsx __name injection). */

export function extractNiobePayloads() {
  const payloads = []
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
}

export function readPageMeta() {
  const meta = (prop) =>
    document.querySelector(`meta[property="${prop}"]`)?.getAttribute('content') ??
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
}

export async function fetchAvailabilityCalendar(args) {
  const listingId =
    typeof args === 'string' ? args : (args?.listingId ?? args?.airbnbId)
  const queryHash = typeof args === 'object' ? args?.queryHash : undefined
  const operationName = 'PdpAvailabilityCalendar'
  const AIRBNB_API_KEY = 'd306zoyjsyarp7ifhu67rjxn52tv0t20'

  let hash = queryHash || globalThis.__listlyGraphqlHashes?.[operationName] || null

  if (!hash) {
    hash = document.documentElement.innerHTML.match(
      new RegExp(`${operationName}/([a-f0-9]{64})`),
    )?.[1]
  }

  if (!hash) {
    const scriptUrls = [...document.querySelectorAll('script[src]')]
      .map((script) => script.getAttribute('src'))
      .filter(Boolean)

    for (const src of scriptUrls) {
      try {
        const res = await fetch(src, { credentials: 'omit' })
        if (!res.ok) continue
        const text = await res.text()
        const match = text.match(
          new RegExp(`${operationName}/([a-f0-9]{64})`),
        )
        if (match) {
          hash = match[1]
          break
        }
      } catch {
        // ignore bundle fetch failures
      }
    }
  }

  if (!hash) {
    return {
      __listlyScrapeError: true,
      operationName,
      message: 'hash not found',
    }
  }

  const now = new Date()
  const locale = document.documentElement.lang?.trim() || 'en-US'
  const currency =
    document.documentElement.getAttribute('data-currency')?.trim() || 'USD'
  const variables = {
    request: {
      count: 12,
      listingId,
      month: now.getUTCMonth() + 1,
      year: now.getUTCFullYear(),
    },
  }

  const params = new URLSearchParams({
    operationName,
    locale,
    currency,
    variables: JSON.stringify(variables),
    extensions: JSON.stringify({
      persistedQuery: { version: 1, sha256Hash: hash },
    }),
  })

  const res = await fetch(
    `/api/v3/${operationName}/${hash}?${params.toString()}`,
    {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-Airbnb-API-Key': AIRBNB_API_KEY,
        'X-Airbnb-GraphQL-Platform': 'web',
        'X-Airbnb-GraphQL-Platform-Client': 'minimalist-niobe',
        'X-Niobe-Short-Circuited': 'true',
        'X-Airbnb-Supports-Airlock-V2': 'true',
      },
    },
  )

  if (!res.ok) {
    return {
      __listlyScrapeError: true,
      operationName,
      hash,
      status: res.status,
    }
  }

  try {
    return await res.json()
  } catch {
    return {
      __listlyScrapeError: true,
      operationName,
      hash,
      status: res.status,
      message: 'invalid json',
    }
  }
}

export async function fetchBookItQuote(args) {
  const { listingId, checkIn, checkOut, queryHash } = args
  const operationName = 'StaysPdpBookItQuery'
  const AIRBNB_API_KEY = 'd306zoyjsyarp7ifhu67rjxn52tv0t20'

  let hash = queryHash || globalThis.__listlyGraphqlHashes?.[operationName] || null

  if (!hash) {
    hash = document.documentElement.innerHTML.match(
      new RegExp(`${operationName}/([a-f0-9]{64})`),
    )?.[1]
  }

  if (!hash) {
    const scriptUrls = [...document.querySelectorAll('script[src]')]
      .map((script) => script.getAttribute('src'))
      .filter(Boolean)

    for (const src of scriptUrls) {
      try {
        const res = await fetch(src, { credentials: 'omit' })
        if (!res.ok) continue
        const text = await res.text()
        const match = text.match(
          new RegExp(`${operationName}/([a-f0-9]{64})`),
        )
        if (match) {
          hash = match[1]
          break
        }
      } catch {
        // ignore bundle fetch failures
      }
    }
  }

  if (!hash) {
    return {
      __listlyScrapeError: true,
      operationName,
      message: 'hash not found',
    }
  }

  const locale = document.documentElement.lang?.trim() || 'en-US'
  const currency =
    document.documentElement.getAttribute('data-currency')?.trim() || 'USD'
  const listingRelay = btoa(`DemandStayListing:${listingId}`)
  const variables = {
    id: listingRelay,
    dateRange: {
      startDate: checkIn,
      endDate: checkOut,
    },
    guestCounts: {
      numberOfAdults: 1,
    },
    includePdpMigrationBookItCalendarSheetFragment: true,
    includePdpMigrationBookItFloatingFooterFragment: false,
    includePdpMigrationBookItNavFragment: false,
    includePdpMigrationBookItSidebarFragment: true,
    includePdpMigrationCancellationPolicyPickerModalFragment: false,
    includeOverviewMerchandisingTipsFragment: false,
    includeStaysPdpPriceHeatmapFragment: false,
    priceHeatmapDateRange: {
      startDate: checkIn,
      endDate: checkOut,
    },
  }

  const params = new URLSearchParams({
    operationName,
    locale,
    currency,
    variables: JSON.stringify(variables),
    extensions: JSON.stringify({
      persistedQuery: { version: 1, sha256Hash: hash },
    }),
  })

  const res = await fetch(
    `/api/v3/${operationName}/${hash}?${params.toString()}`,
    {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-Airbnb-API-Key': AIRBNB_API_KEY,
        'X-Airbnb-GraphQL-Platform': 'web',
        'X-Airbnb-GraphQL-Platform-Client': 'minimalist-niobe',
        'X-Niobe-Short-Circuited': 'true',
        'X-Airbnb-Supports-Airlock-V2': 'true',
      },
    },
  )

  if (!res.ok) {
    return {
      __listlyScrapeError: true,
      operationName,
      hash,
      status: res.status,
    }
  }

  try {
    return await res.json()
  } catch {
    return {
      __listlyScrapeError: true,
      operationName,
      hash,
      status: res.status,
      message: 'invalid json',
    }
  }
}
