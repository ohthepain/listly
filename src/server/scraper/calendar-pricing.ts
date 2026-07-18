import type { ScrapedCalendarBlock } from './index'
import type { Page } from 'playwright'
import { fetchBookItQuotePayload, describeListlyScrapeError, getCapturedGraphqlHashes } from './calendar-api'
import {
  deepCollect,
  extractPrice,
  firstNumber,
  firstString,
  flattenNiobePayloads,
} from './extract'

export type CalendarDayState = {
  available: boolean
  availableForCheckin: boolean
  minNights: number
  price: number | null
}

export type ScrapeLogFn = (
  message: string,
  level?: 'info' | 'error',
) => void

function dateOnly(d: Date): Date {
  return new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`)
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function collectPriceFields(record: Record<string, unknown>) {
  const fields: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(record)) {
    if (/price|rate|cost|amount/i.test(key)) {
      fields[key] = value
    }
  }
  return fields
}

export function dayPrice(record: Record<string, unknown>): number | null {
  return (
    extractPrice(record.price) ??
    extractPrice(record.priceFormatted) ??
    extractPrice(record.priceLocal) ??
    extractPrice(record.localPriceFormatted) ??
    extractPrice(record.localizedPrice) ??
    extractPrice(record.nightlyPrice) ??
    extractPrice(record.listingNightlyPrice) ??
    extractPrice(record.nativePrice) ??
    extractPrice(record.rate) ??
    extractPrice(record.rateAmount) ??
    extractPrice(record.barPrice) ??
    extractPrice(record.displayPrice) ??
    extractPrice(record.unformattedPrice)
  )
}

function readDayState(record: Record<string, unknown>): CalendarDayState | null {
  const date =
    firstString([
      record.calendarDate,
      record.date,
      record.isoDate,
      record.day,
    ]) ?? null
  if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return null

  const available =
    record.available !== false &&
    record.bookable !== false &&
    record.availableForCheckin !== false
  const availableForCheckin = record.availableForCheckin !== false
  const minNights = Math.max(
    1,
    firstNumber([record.minNights, record.minimumNights, record.minStay]) ?? 1,
  )
  const price = dayPrice(record)

  return {
    available,
    availableForCheckin,
    minNights,
    price: available ? price : null,
  }
}

function summarizeRawCalendarRecord(record: Record<string, unknown>) {
  const priceFields = collectPriceFields(record)
  return {
    calendarDate: firstString([
      record.calendarDate,
      record.date,
      record.isoDate,
      record.day,
    ]),
    available: record.available,
    bookable: record.bookable,
    availableForCheckin: record.availableForCheckin,
    availableForCheckout: record.availableForCheckout,
    minNights: record.minNights ?? record.minimumNights ?? record.minStay,
    maxNights: record.maxNights ?? record.maximumNights ?? record.maxStay,
    priceFields,
  }
}

export type CalendarDayDebugEntry = {
  date: string
  parsed: CalendarDayState
  raw: ReturnType<typeof summarizeRawCalendarRecord>
}

function collectCalendarDayDebugEntries(
  payloads: unknown[],
): CalendarDayDebugEntry[] {
  const entries = new Map<string, CalendarDayDebugEntry>()

  const remember = (record: Record<string, unknown>) => {
    const state = readDayState(record)
    if (!state) return
    const date = firstString([
      record.calendarDate,
      record.date,
      record.isoDate,
      record.day,
    ])
    if (!date) return
    entries.set(date.slice(0, 10), {
      date: date.slice(0, 10),
      parsed: state,
      raw: summarizeRawCalendarRecord(record),
    })
  }

  for (const root of flattenNiobePayloads(payloads)) {
    const calendarMonths = deepCollect(root, (key) =>
      [
        'calendarMonths',
        'calendarMonth',
        'months',
        'availabilityCalendar',
        'pdpAvailabilityCalendar',
      ].includes(key),
    )

    for (const month of calendarMonths) {
      deepCollect(month, (key, value) => {
        if (
          key !== 'days' &&
          key !== 'calendarDays' &&
          key !== 'availabilityDays'
        ) {
          return false
        }
        return Array.isArray(value)
      }).forEach((days) => {
        if (!Array.isArray(days)) return
        for (const day of days) {
          if (typeof day !== 'object' || day === null) continue
          remember(day as Record<string, unknown>)
        }
        return false
      })
    }

    const dayNodes = deepCollect(root, (_key, value) => {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return false
      }
      const record = value as Record<string, unknown>
      const date = firstString([
        record.calendarDate,
        record.date,
        record.isoDate,
      ])
      if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return false
      return (
        'available' in record ||
        'bookable' in record ||
        'availableForCheckin' in record ||
        Object.keys(record).some((key) => /price|rate/i.test(key))
      )
    })

    for (const day of dayNodes) {
      if (typeof day !== 'object' || day === null) continue
      remember(day as Record<string, unknown>)
    }
  }

  return [...entries.values()].sort((a, b) => a.date.localeCompare(b.date))
}

function logCalendarParseDebug(
  entries: CalendarDayDebugEntry[],
  log: ScrapeLogFn,
) {
  const available = entries.filter((entry) => entry.parsed.available)
  const unavailableSample = entries
    .filter((entry) => !entry.parsed.available)
    .slice(0, 5)

  log(`Calendar entries parsed: ${entries.length} day(s)`)

  if (available.length > 0) {
    log(`Available calendar entries (${available.length}):`)
    for (const entry of available) {
      log(
        `  ${entry.date} ${JSON.stringify({
          parsed: entry.parsed,
          raw: entry.raw,
        })}`,
      )
    }
  } else {
    log('Available calendar entries: none')
  }

  if (unavailableSample.length > 0) {
    log(
      `Unavailable calendar sample (${unavailableSample.length} of ${entries.length - available.length}):`,
    )
    for (const entry of unavailableSample) {
      log(
        `  ${entry.date} ${JSON.stringify({
          parsed: entry.parsed,
          raw: entry.raw,
        })}`,
      )
    }
  }
}

export function parseCalendarDays(
  payloads: unknown[],
): Map<string, CalendarDayState> {
  const dayMap = new Map<string, CalendarDayState>()

  for (const root of flattenNiobePayloads(payloads)) {
    const calendarMonths = deepCollect(root, (key) =>
      [
        'calendarMonths',
        'calendarMonth',
        'months',
        'availabilityCalendar',
        'pdpAvailabilityCalendar',
      ].includes(key),
    )

    for (const month of calendarMonths) {
      deepCollect(month, (key, value) => {
        if (
          key !== 'days' &&
          key !== 'calendarDays' &&
          key !== 'availabilityDays'
        ) {
          return false
        }
        return Array.isArray(value)
      }).forEach((days) => {
        if (!Array.isArray(days)) return
        for (const day of days) {
          if (typeof day !== 'object' || day === null) continue
          const record = day as Record<string, unknown>
          const state = readDayState(record)
          if (!state) continue
          const date = firstString([
            record.calendarDate,
            record.date,
            record.isoDate,
            record.day,
          ])
          if (!date) continue
          dayMap.set(date.slice(0, 10), state)
        }
        return false
      })
    }

    const dayNodes = deepCollect(root, (_key, value) => {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return false
      }
      const record = value as Record<string, unknown>
      const date = firstString([
        record.calendarDate,
        record.date,
        record.isoDate,
      ])
      if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return false
      return (
        'available' in record ||
        'bookable' in record ||
        'availableForCheckin' in record ||
        Object.keys(record).some((key) => /price|rate/i.test(key))
      )
    })

    for (const day of dayNodes) {
      if (typeof day !== 'object' || day === null) continue
      const record = day as Record<string, unknown>
      const state = readDayState(record)
      if (!state) continue
      const date = firstString([
        record.calendarDate,
        record.date,
        record.isoDate,
      ])
      if (!date) continue
      dayMap.set(date.slice(0, 10), state)
    }
  }

  return dayMap
}

export function diagnoseCalendarPricing(payloads: unknown[]) {
  const dayMap = parseCalendarDays(payloads)
  const entries = [...dayMap.entries()].sort(([a], [b]) => a.localeCompare(b))
  const available = entries.filter(([, state]) => state.available)
  const priced = available.filter(([, state]) => state.price != null)

  const sampleAvailableWithoutPrice = entries
    .filter(([, state]) => state.available && state.price == null)
    .slice(0, 3)
    .map(([date]) => date)

  const sampleDayRecords = entries.slice(0, 5).map(([date, state]) => ({
    date,
    ...state,
  }))

  const rawSamples: Array<{ date: string; fields: Record<string, unknown> }> =
    []
  for (const root of flattenNiobePayloads(payloads)) {
    deepCollect(root, (_key, value) => {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return false
      }
      const record = value as Record<string, unknown>
      const date = firstString([
        record.calendarDate,
        record.date,
        record.isoDate,
      ])
      if (!date) return false
      return Object.keys(collectPriceFields(record)).length > 0
    }).forEach((value) => {
      if (rawSamples.length >= 5) return
      const record = value as Record<string, unknown>
      const date =
        firstString([record.calendarDate, record.date, record.isoDate]) ?? '?'
      rawSamples.push({ date, fields: collectPriceFields(record) })
    })
  }

  return {
    dayCount: entries.length,
    availableCount: available.length,
    pricedCount: priced.length,
    sampleAvailableWithoutPrice,
    sampleDayRecords,
    rawPriceFieldSamples: rawSamples,
  }
}

export function extractBookItNightlyPrice(
  payload: unknown,
  nights: number,
): number | null {
  const displays = deepCollect(payload, (key) => key === 'structuredDisplayPrice')
  for (const display of displays) {
    if (typeof display !== 'object' || display === null) continue
    const record = display as Record<string, unknown>
    const primaryLine =
      typeof record.primaryLine === 'object' && record.primaryLine !== null
        ? (record.primaryLine as Record<string, unknown>)
        : null
    const qualifier =
      typeof primaryLine?.qualifier === 'string'
        ? primaryLine.qualifier.toLowerCase()
        : ''

    const lineAmount =
      extractPrice(primaryLine?.discountedPrice) ??
      extractPrice(primaryLine?.originalPrice) ??
      extractPrice(record.primaryLine) ??
      extractPrice(record.secondaryLine) ??
      extractPrice(record.discountedPrice) ??
      extractPrice(record.originalPrice) ??
      extractPrice(record.price)

    if (lineAmount != null) {
      if (qualifier.includes('month') && nights > 0) {
        return Math.round(lineAmount / nights)
      }
      if (qualifier.includes('night') || qualifier.includes('total')) {
        return Math.round(lineAmount)
      }
      if (nights > 1 && lineAmount > 300) {
        return Math.round(lineAmount / nights)
      }
      return Math.round(lineAmount)
    }

    const total =
      extractPrice(record.total) ??
      extractPrice(record.originalTotal) ??
      extractPrice(record.discountedTotal)
    if (total != null && nights > 0) {
      return Math.round(total / nights)
    }
  }

  for (const key of ['barPrice', 'nightlyPrice', 'displayPrice'] as const) {
    const values = deepCollect(payload, (candidate) => candidate === key)
    for (const value of values) {
      const price = extractPrice(value)
      if (price != null) return price
    }
  }

  const nested = deepCollect(payload, (key) =>
    ['nightlyPrice', 'nightlyRate', 'pricePerNight'].includes(key),
  )
  for (const value of nested) {
    const price = extractPrice(value)
    if (price != null) return price
  }

  return null
}

function coalesceDayMapToBlocks(
  dayMap: Map<string, CalendarDayState>,
): ScrapedCalendarBlock[] {
  const sorted = [...dayMap.entries()].sort(([a], [b]) => a.localeCompare(b))
  if (sorted.length === 0) return []

  const blocks: ScrapedCalendarBlock[] = []
  let start = sorted[0][0]
  let end = sorted[0][0]
  let state = sorted[0][1]

  const same = (a: CalendarDayState, b: CalendarDayState) =>
    a.available === b.available && a.price === b.price

  for (let i = 1; i < sorted.length; i++) {
    const [date, nextState] = sorted[i]
    const prev = new Date(`${end}T00:00:00.000Z`)
    prev.setUTCDate(prev.getUTCDate() + 1)
    const contiguous = prev.toISOString().slice(0, 10) === date

    if (contiguous && same(state, nextState)) {
      end = date
    } else {
      blocks.push({
        startDate: dateOnly(new Date(`${start}T00:00:00.000Z`)),
        endDate: dateOnly(new Date(`${end}T00:00:00.000Z`)),
        available: state.available,
        price: state.price,
      })
      start = date
      end = date
      state = nextState
    }
  }

  blocks.push({
    startDate: dateOnly(new Date(`${start}T00:00:00.000Z`)),
    endDate: dateOnly(new Date(`${end}T00:00:00.000Z`)),
    available: state.available,
    price: state.price,
  })

  return blocks
}

type CheckInProbe = {
  checkIn: string
  checkOut: string
  nights: number
  dates: string[]
}

function buildCheckInProbes(dayMap: Map<string, CalendarDayState>): CheckInProbe[] {
  const sorted = [...dayMap.entries()]
    .filter(([, state]) => state.available)
    .sort(([a], [b]) => a.localeCompare(b))

  const probes: CheckInProbe[] = []
  let index = 0

  while (index < sorted.length) {
    const [startDate, startState] = sorted[index]
    const dates = [startDate]
    let cursor = index + 1

    while (cursor < sorted.length) {
      const [date, state] = sorted[cursor]
      const prev = new Date(`${dates.at(-1)!}T00:00:00.000Z`)
      prev.setUTCDate(prev.getUTCDate() + 1)
      if (prev.toISOString().slice(0, 10) !== date) break
      if (!state.available || state.price != null) break
      dates.push(date)
      cursor += 1
    }

    const needsPrice = dates.some((date) => dayMap.get(date)?.price == null)
    if (needsPrice && startState.availableForCheckin) {
      const nights = Math.max(1, startState.minNights)
      probes.push({
        checkIn: startDate,
        checkOut: addDaysIso(startDate, nights),
        nights,
        dates,
      })
    }

    index = Math.max(index + 1, cursor)
  }

  return probes
}

export async function buildCalendarBlocks(
  payloads: unknown[],
  page: Page | null,
  airbnbId: string,
  onLog?: ScrapeLogFn,
): Promise<ScrapedCalendarBlock[]> {
  const log = onLog ?? (() => {})
  const calendarDebugEntries = collectCalendarDayDebugEntries(payloads)
  logCalendarParseDebug(calendarDebugEntries, log)

  const dayMap = parseCalendarDays(payloads)
  const diagnosis = diagnoseCalendarPricing(payloads)

  log(
    `Calendar parse: ${diagnosis.dayCount} days, ${diagnosis.availableCount} available, ${diagnosis.pricedCount} with calendar price`,
  )

  if (diagnosis.rawPriceFieldSamples.length > 0) {
    log(
      `Calendar price fields sample: ${JSON.stringify(diagnosis.rawPriceFieldSamples.slice(0, 2))}`,
    )
  } else if (diagnosis.availableCount > 0) {
    log('Calendar response has no price* fields on day objects')
  }

  const needsBookIt = page != null && buildCheckInProbes(dayMap).length > 0

  if (needsBookIt) {
    const probes = buildCheckInProbes(dayMap)
    const maxProbes = Number(process.env.SCRAPER_MAX_PRICE_PROBES ?? 24)
    const selected = probes.slice(0, maxProbes)
    log(
      `Fetching BookIt prices for ${selected.length}/${probes.length} available block(s)…`,
    )
    const hashes = await getCapturedGraphqlHashes(page)
    log(
      `Captured GraphQL hashes: ${Object.keys(hashes).join(', ') || 'none'}`,
    )

    let pricedBlocks = 0
    for (const probe of selected) {
      try {
        const payload = await fetchBookItQuotePayload(page, {
          listingId: airbnbId,
          checkIn: probe.checkIn,
          checkOut: probe.checkOut,
        })
        const scrapeError = describeListlyScrapeError(payload)
        if (scrapeError) {
          log(`BookIt ${probe.checkIn} → ${scrapeError}`, 'error')
          continue
        }
        if (!payload) {
          log(`BookIt ${probe.checkIn} → empty response`, 'error')
          continue
        }
        if (JSON.stringify(payload).includes('PERMISSION_DENIED')) {
          log(`BookIt ${probe.checkIn} → permission denied`, 'error')
          continue
        }

        const nightly = extractBookItNightlyPrice(payload, probe.nights)
        if (nightly == null) {
          const unavailability = deepCollect(
            payload,
            (key) => key === 'unavailabilityMessage',
          )
            .map((value) => (typeof value === 'string' ? value : null))
            .find(Boolean)
          log(
            `BookIt ${probe.checkIn} → no nightly price${
              unavailability ? ` (${unavailability})` : ''
            }`,
            'error',
          )
          continue
        }

        for (const date of probe.dates) {
          const state = dayMap.get(date)
          if (!state?.available || state.price != null) continue
          dayMap.set(date, { ...state, price: nightly })
        }
        pricedBlocks += 1
        log(`BookIt ${probe.checkIn} → $${nightly}/night (${probe.nights} night window)`)
      } catch (e) {
        log(
          `BookIt ${probe.checkIn} failed: ${e instanceof Error ? e.message : String(e)}`,
          'error',
        )
      }
    }

    const pricedAfter = [...dayMap.values()].filter(
      (state) => state.available && state.price != null,
    ).length
    log(
      `BookIt priced ${pricedBlocks} block probe(s); ${pricedAfter}/${diagnosis.availableCount} available days now have prices`,
    )
  }

  return coalesceDayMapToBlocks(dayMap)
}
