import type { DateBlock, Timeline, TimelineEvent } from '../types/api'

export function toDateOnlyString(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function parseDateOnly(s: string): Date {
  const d = new Date(`${s}T00:00:00.000Z`)
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${s}`)
  return d
}

type DayState = {
  available: boolean
  price: number | null
}

function expandBlocksToDays(
  blocks: DateBlock[],
  from: Date,
  to: Date,
): Map<string, DayState> {
  const days = new Map<string, DayState>()
  for (const block of blocks) {
    const start = parseDateOnly(block.startDate)
    const end = parseDateOnly(block.endDate)
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      if (d < from || d > to) continue
      days.set(toDateOnlyString(d), {
        available: block.available,
        price: block.price,
      })
    }
  }
  return days
}

function coalesceDaysToBlocks(days: Map<string, DayState>): DateBlock[] {
  const sorted = [...days.entries()].sort(([a], [b]) => a.localeCompare(b))
  if (sorted.length === 0) return []

  const blocks: DateBlock[] = []
  let currentStart = sorted[0][0]
  let currentEnd = sorted[0][0]
  let currentState = sorted[0][1]

  const sameState = (a: DayState, b: DayState) =>
    a.available === b.available && a.price === b.price

  for (let i = 1; i < sorted.length; i++) {
    const [date, state] = sorted[i]
    const prevDate = sorted[i - 1][0]
    const prev = parseDateOnly(prevDate)
    const nextDay = new Date(prev)
    nextDay.setUTCDate(nextDay.getUTCDate() + 1)
    const contiguous = toDateOnlyString(nextDay) === date

    if (contiguous && sameState(state, currentState)) {
      currentEnd = date
    } else {
      blocks.push({
        id: `${currentStart}:${currentEnd}`,
        startDate: currentStart,
        endDate: currentEnd,
        available: currentState.available,
        price: currentState.price,
      })
      currentStart = date
      currentEnd = date
      currentState = state
    }
  }

  blocks.push({
    id: `${currentStart}:${currentEnd}`,
    startDate: currentStart,
    endDate: currentEnd,
    available: currentState.available,
    price: currentState.price,
  })

  return blocks
}

function diffDayMaps(
  before: Map<string, DayState>,
  after: Map<string, DayState>,
): DateBlock[] {
  const changed = new Map<string, DayState>()
  for (const [day, state] of after) {
    const prev = before.get(day)
    if (
      !prev ||
      prev.available !== state.available ||
      prev.price !== state.price
    ) {
      changed.set(day, state)
    }
  }
  return coalesceDaysToBlocks(changed)
}

export function buildTimeline(args: {
  startDate: Date
  horizonDays?: number
  snapshots: Array<{
    observedAt: Date
    blocks: DateBlock[]
  }>
}): Timeline {
  const horizonDays = args.horizonDays ?? 365
  const endDate = new Date(args.startDate)
  endDate.setUTCDate(endDate.getUTCDate() + horizonDays)

  const ordered = [...args.snapshots].sort(
    (a, b) => a.observedAt.getTime() - b.observedAt.getTime(),
  )
  if (ordered.length === 0) {
    return { initialState: [], events: [] }
  }

  const initialSnapshot =
    [...ordered]
      .reverse()
      .find((s) => s.observedAt <= args.startDate) ?? ordered[0]

  const initialState = initialSnapshot.blocks.filter((b) => {
    const blockEnd = parseDateOnly(b.endDate)
    const blockStart = parseDateOnly(b.startDate)
    return blockEnd >= args.startDate && blockStart <= endDate
  })

  const events: TimelineEvent[] = []
  const startIdx = ordered.findIndex((s) => s === initialSnapshot)
  let prevDays = expandBlocksToDays(initialState, args.startDate, endDate)

  for (let i = startIdx + 1; i < ordered.length; i++) {
    const snap = ordered[i]
    const nextDays = expandBlocksToDays(snap.blocks, args.startDate, endDate)
    const changedBlocks = diffDayMaps(prevDays, nextDays)
    for (const dateBlock of changedBlocks) {
      events.push({
        observedAt: snap.observedAt.toISOString(),
        dateBlock,
      })
    }
    prevDays = nextDays
  }

  return { initialState, events }
}

export function applyTimelineAt(args: {
  timeline: Timeline
  asOf: Date
}): DateBlock[] {
  const { timeline, asOf } = args
  const days = expandBlocksToDays(
    timeline.initialState,
    parseDateOnly('1970-01-01'),
    new Date('2099-12-31'),
  )

  for (const event of timeline.events) {
    if (new Date(event.observedAt) > asOf) break
    const block = event.dateBlock
    const start = parseDateOnly(block.startDate)
    const end = parseDateOnly(block.endDate)
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      days.set(toDateOnlyString(d), {
        available: block.available,
        price: block.price,
      })
    }
  }

  return coalesceDaysToBlocks(days)
}

export function currentBlocksFromTimeline(timeline: Timeline): DateBlock[] {
  const asOf =
    timeline.events.length > 0
      ? new Date(timeline.events[timeline.events.length - 1].observedAt)
      : new Date()
  return applyTimelineAt({ timeline, asOf })
}

export function tonightFromBlocks(
  blocks: DateBlock[],
  tonight: Date,
): { price: number | null; available: boolean | null } {
  const key = toDateOnlyString(tonight)
  for (const block of blocks) {
    if (key >= block.startDate && key <= block.endDate) {
      return { price: block.price, available: block.available }
    }
  }
  return { price: null, available: null }
}

export function nextAvailableFromBlocks(
  blocks: DateBlock[],
  fromDate: Date,
  horizonDays = 365,
): { price: number | null; date: string | null } {
  const start = new Date(fromDate)
  start.setUTCDate(start.getUTCDate() + 1)
  const end = new Date(fromDate)
  end.setUTCDate(end.getUTCDate() + horizonDays)

  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = toDateOnlyString(d)
    for (const block of blocks) {
      if (key >= block.startDate && key <= block.endDate) {
        if (block.available) {
          return { price: block.price, date: key }
        }
        break
      }
    }
  }

  return { price: null, date: null }
}
