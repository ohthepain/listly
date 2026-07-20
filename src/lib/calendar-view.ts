import type { DateBlock } from '../types/api'
import { parseDateOnly, toDateOnlyString } from './timeline'

export const CALENDAR_NIGHT_WIDTH_PX = 44
export const CALENDAR_DAY_COUNT = 60

export type CalendarNight = {
  date: string
  available: boolean
  price: number | null
  blockId: string | null
}

export type CalendarHeaderDay = {
  date: string
  monthLabel: string | null
  dayLabel: string
  isToday: boolean
}

export type CalendarSegment =
  | {
      kind: 'block'
      block: DateBlock
      nights: number
      key: string
    }
  | {
      kind: 'gap'
      nights: number
      key: string
    }

export function calendarRangeStart(from = new Date()): Date {
  const start = new Date(from)
  start.setUTCHours(0, 0, 0, 0)
  return start
}

export function calendarRangeEnd(start: Date, dayCount: number): Date {
  const end = new Date(start)
  end.setUTCDate(end.getUTCDate() + dayCount - 1)
  return end
}

export function buildCalendarNights(
  blocks: DateBlock[],
  start: Date,
  dayCount: number,
): CalendarNight[] {
  const end = calendarRangeEnd(start, dayCount)
  const dayMap = new Map<string, { available: boolean; price: number | null; blockId: string }>()

  for (const block of blocks) {
    const blockStart = parseDateOnly(block.startDate)
    const blockEnd = parseDateOnly(block.endDate)
    for (let d = new Date(blockStart); d <= blockEnd; d.setUTCDate(d.getUTCDate() + 1)) {
      if (d < start || d > end) continue
      dayMap.set(toDateOnlyString(d), {
        available: block.available,
        price: block.price,
        blockId: block.id,
      })
    }
  }

  const nights: CalendarNight[] = []
  for (let index = 0; index < dayCount; index += 1) {
    const date = new Date(start)
    date.setUTCDate(date.getUTCDate() + index)
    const key = toDateOnlyString(date)
    const state = dayMap.get(key)
    nights.push({
      date: key,
      available: state?.available ?? false,
      price: state?.price ?? null,
      blockId: state?.blockId ?? null,
    })
  }

  return nights
}

export function buildCalendarHeaderDays(
  start: Date,
  dayCount: number,
  today = new Date(),
): CalendarHeaderDay[] {
  const todayKey = toDateOnlyString(today)
  const days: CalendarHeaderDay[] = []

  for (let index = 0; index < dayCount; index += 1) {
    const date = new Date(start)
    date.setUTCDate(date.getUTCDate() + index)
    const key = toDateOnlyString(date)
    const dayNumber = date.getUTCDate()
    const showMonth = dayNumber === 1 || index === 0
    days.push({
      date: key,
      monthLabel: showMonth
        ? date.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' })
        : null,
      dayLabel: String(dayNumber),
      isToday: key === todayKey,
    })
  }

  return days
}

function segmentKeyForNight(night: CalendarNight): string {
  return `${night.blockId ?? 'gap'}:${night.available}:${night.price ?? 'null'}`
}

export function buildCalendarSegments(nights: CalendarNight[]): CalendarSegment[] {
  const segments: CalendarSegment[] = []
  let index = 0

  while (index < nights.length) {
    const startNight = nights[index]
    const startKey = segmentKeyForNight(startNight)
    let nightsInSegment = 1

    while (index + nightsInSegment < nights.length) {
      const nextNight = nights[index + nightsInSegment]
      if (segmentKeyForNight(nextNight) !== startKey) break
      nightsInSegment += 1
    }

    if (startNight.blockId) {
      segments.push({
        kind: 'block',
        block: {
          id: startNight.blockId,
          startDate: startNight.date,
          endDate: nights[index + nightsInSegment - 1].date,
          available: startNight.available,
          price: startNight.price,
        },
        nights: nightsInSegment,
        key: `${startNight.blockId}-${startNight.date}`,
      })
    } else {
      segments.push({
        kind: 'gap',
        nights: nightsInSegment,
        key: `gap-${startNight.date}-${nightsInSegment}`,
      })
    }

    index += nightsInSegment
  }

  return segments
}

export function calendarTrackWidthPx(dayCount: number): number {
  return dayCount * CALENDAR_NIGHT_WIDTH_PX
}
