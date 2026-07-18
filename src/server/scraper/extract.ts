function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const GUEST_PICKER_LABELS = new Set([
  'Adults',
  'Children',
  'Infants',
  'Pets',
  'Today',
  'Tomorrow',
  'This weekend',
  'Photography',
])

const COUNTRY_NAMES: Record<string, string> = {
  US: 'United States',
  CA: 'Canada',
  GB: 'United Kingdom',
  AU: 'Australia',
  NZ: 'New Zealand',
  FR: 'France',
  DE: 'Germany',
  ES: 'Spain',
  IT: 'Italy',
  PT: 'Portugal',
  MX: 'Mexico',
  BR: 'Brazil',
  JP: 'Japan',
}

export function isPlausibleLocationLabel(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length < 2) return false
  if (/^\d{4}$/.test(trimmed)) return false
  if (/^\d+$/.test(trimmed)) return false
  if (GUEST_PICKER_LABELS.has(trimmed)) return false
  return true
}

export function normalizeCountry(value: string | null | undefined): string | null {
  if (!value?.trim()) return null
  const trimmed = value.trim()
  if (!isPlausibleLocationLabel(trimmed)) return null
  const code = trimmed.toUpperCase()
  return COUNTRY_NAMES[code] ?? trimmed
}

export function humanizeSnakeCase(value: string): string {
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function parseAirbnbDocumentTitle(title: string): {
  city: string | null
  region: string | null
  country: string | null
} {
  const match = title.match(/\s+for Rent in\s+(.+?)\s+-\s+Airbnb\s*$/i)
  if (!match) return { city: null, region: null, country: null }
  const parts = match[1]
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  return {
    city: parts[0] ?? null,
    region: parts[1] ?? null,
    country: parts.at(-1) ?? null,
  }
}

export function parseAirbnbSharingTitle(title: string): {
  city: string | null
  rating: number | null
  bedrooms: number | null
  beds: number | null
  bathrooms: number | null
} {
  const cityMatch = title.match(
    /\b(?:Home|Room|Apartment|Condo|Guesthouse|Cottage|Loft|Villa|Chalet|Studio|House)\s+in\s+(.+?)\s·/i,
  )
  const ratingMatch = title.match(/★\s*(\d+(?:\.\d+)?)/)
  const bedroomMatch = title.match(/(\d+(?:\.\d+)?)\s+bedrooms?\b/i)
  const bedMatch = title.match(/(\d+(?:\.\d+)?)\s+beds?\b/i)
  const bathMatch = title.match(/(\d+(?:\.\d+)?)\s+(?:private\s+)?baths?\b/i)

  return {
    city: cityMatch?.[1]?.trim() ?? null,
    rating: ratingMatch ? Number(ratingMatch[1]) : null,
    bedrooms: bedroomMatch ? Number(bedroomMatch[1]) : null,
    beds: bedMatch ? Number(bedMatch[1]) : null,
    bathrooms: bathMatch ? Number(bathMatch[1]) : null,
  }
}

export function extractLocalizedString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (!isObject(value)) return null
  const content = isObject(value.content) ? value.content : null
  return firstString([
    value.localizedString,
    value.localizedStringWithTranslationPreference,
    value.source,
    content?.localizedString,
    content?.localizedStringWithTranslationPreference,
    content?.source,
  ])
}

export function collectSharingConfigs(
  roots: unknown[],
): Array<Record<string, unknown>> {
  const configs: Array<Record<string, unknown>> = []
  for (const root of roots) {
    deepCollect(root, (key, value) => {
      if (key !== 'sharingConfig' || !isObject(value)) return false
      if (
        typeof value.title === 'string' ||
        extractLocalizedString(value.ugcTitle) ||
        typeof value.propertyType === 'string'
      ) {
        configs.push(value)
      }
      return false
    })
  }
  return configs
}

export function collectStayListingData(
  roots: unknown[],
): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = []
  for (const root of roots) {
    deepCollect(root, (key, value) => {
      if (key !== 'stayListingData' || !isObject(value)) return false
      if (typeof value.city === 'string' || typeof value.country === 'string') {
        rows.push(value)
      }
      return false
    })
  }
  return rows
}

export function findListingTitles(roots: unknown[]): string[] {
  return roots
    .flatMap((root) =>
      deepCollect(
        root,
        (key, value) => key === 'listingTitle' && typeof value === 'string',
      ),
    )
    .filter(
      (value): value is string =>
        typeof value === 'string' &&
        value.trim().length > 0 &&
        isPlausibleLocationLabel(value) &&
        !value.includes('for Rent in'),
    )
}

export function findLocalizedLocations(roots: unknown[]): string[] {
  return roots
    .flatMap((root) =>
      deepCollect(
        root,
        (key, value) =>
          key === 'localizedLocation' && typeof value === 'string',
      ),
    )
    .filter(
      (value): value is string =>
        typeof value === 'string' && isPlausibleLocationLabel(value),
    )
}

export function findPublicAddresses(roots: unknown[]): string[] {
  return roots
    .flatMap((root) =>
      deepCollect(
        root,
        (key, value) => key === 'publicAddress' && typeof value === 'string',
      ),
    )
    .filter(
      (value): value is string =>
        typeof value === 'string' && isPlausibleLocationLabel(value),
    )
}

export function sharingConfigTitle(config: Record<string, unknown>): string | null {
  return (
    firstString([config.title, extractLocalizedString(config.ugcTitle)]) ?? null
  )
}

export function deepCollect(
  value: unknown,
  predicate: (key: string, value: unknown) => boolean,
): unknown[] {
  const out: unknown[] = []
  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item)
      return
    }
    if (!isObject(node)) return
    for (const [key, child] of Object.entries(node)) {
      if (predicate(key, child)) out.push(child)
      walk(child)
    }
  }
  walk(value)
  return out
}

export function firstString(values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return null
}

export function firstNumber(values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string' && value.trim()) {
      const n = Number(value)
      if (Number.isFinite(n)) return n
    }
  }
  return null
}

/** Parse Airbnb price fields (numbers, formatted strings, nested amount objects). */
export function extractPrice(value: unknown): number | null {
  if (value == null) return null

  const direct = firstNumber([value])
  if (direct != null) return direct

  if (typeof value === 'string') {
    const match = value.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/)
    if (match) {
      const n = Number(match[1])
      if (Number.isFinite(n)) return n
    }
    return null
  }

  if (!isObject(value)) return null

  const amountMicros = firstNumber([value.amountMicros, value.micros])
  if (amountMicros != null) {
    return amountMicros >= 10_000 ? amountMicros / 1_000_000 : amountMicros
  }

  return (
    firstNumber([
      value.amount,
      value.nativeAmount,
      value.rate,
      value.rateAmount,
      value.total,
      value.totalAmount,
    ]) ??
    extractPrice(value.price) ??
    extractPrice(value.localizedPrice) ??
    extractPrice(value.primaryLine) ??
    extractPrice(value.discountedPrice) ??
    extractPrice(value.originalPrice)
  )
}

export function flattenNiobePayloads(payloads: unknown[]): unknown[] {
  const out: unknown[] = []
  for (const payload of payloads) {
    out.push(payload)
    if (!isObject(payload) || !Array.isArray(payload.niobeClientData)) continue
    for (const entry of payload.niobeClientData) {
      if (Array.isArray(entry) && entry.length >= 2) out.push(entry[1])
    }
  }
  return out
}

export function extractImageUrl(values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.startsWith('http')) return value
    if (isObject(value)) {
      const direct =
        (typeof value.baseUrl === 'string' && value.baseUrl) ||
        (typeof value.url === 'string' && value.url) ||
        (typeof value.picture === 'string' && value.picture)
      if (direct) return direct
    }
  }
  return null
}

export function parseAddress(value: unknown): {
  city: string | null
  neighborhood: string | null
  country: string | null
  formatted: string | null
} {
  if (typeof value === 'string') {
    const parts = value.split(',').map((p) => p.trim()).filter(Boolean)
    const countryCandidate = parts.at(-1) ?? null
    const country =
      countryCandidate && isPlausibleLocationLabel(countryCandidate)
        ? normalizeCountry(countryCandidate)
        : null
    return {
      neighborhood: parts[0] ?? null,
      city: parts.length >= 3 ? (parts[1] ?? null) : null,
      country,
      formatted: value,
    }
  }
  if (!isObject(value)) {
    return { city: null, neighborhood: null, country: null, formatted: null }
  }
  const city =
    firstString([
      value.city,
      value.locality,
      isObject(value.city) ? value.city.name : null,
    ]) ?? null
  const neighborhood =
    firstString([
      value.neighborhood,
      value.district,
      value.subtitle,
      isObject(value.neighborhood) ? value.neighborhood.name : null,
    ]) ?? null
  const country = normalizeCountry(
    firstString([
      isObject(value.country) ? value.country.name : value.country,
      value.countryCode,
    ]),
  )
  const formatted =
    (firstString([
      value.publicAddress,
      value.subtitle,
      value.localizedLocation,
      value.address,
    ]) ??
      [neighborhood, city, country].filter(Boolean).join(', ')) ||
    null
  return { city, neighborhood, country, formatted }
}
