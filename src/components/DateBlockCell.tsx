import { useMemo, type CSSProperties } from 'react'
import type { DateBlock, TimelineEvent } from '../types/api'
import type { CalendarSegment } from '../lib/calendar-view'

type CalendarBlockSegmentProps = {
  segment: Extract<CalendarSegment, { kind: 'block' }>
  selected: boolean
  onSelect: () => void
}

function formatPrice(price: number | null): string {
  if (price == null) return '—'
  return `$${price}`
}

export function CalendarBlockSegment({
  segment,
  selected,
  onSelect,
}: CalendarBlockSegmentProps) {
  const unavailable = !segment.block.available
  const showPerNight = segment.nights === 1 && !unavailable && segment.block.price != null

  return (
    <button
      type="button"
      onClick={onSelect}
      style={
        {
          '--segment-nights': segment.nights,
        } as CSSProperties
      }
      className={`calendar-block-segment ${unavailable ? 'unavailable' : 'available'} ${selected ? 'selected' : ''}`}
      aria-label={`${segment.block.startDate} to ${segment.block.endDate}`}
    >
      <span className="calendar-block-segment-price">
        {unavailable ? '—' : formatPrice(segment.block.price)}
      </span>
      {showPerNight ? (
        <span className="calendar-block-segment-meta">night</span>
      ) : segment.nights > 1 && !unavailable ? (
        <span className="calendar-block-segment-meta">{segment.nights} nights</span>
      ) : null}
    </button>
  )
}

export function CalendarGapSegment({
  segment,
}: {
  segment: Extract<CalendarSegment, { kind: 'gap' }>
}) {
  return (
    <div
      style={
        {
          '--segment-nights': segment.nights,
        } as CSSProperties
      }
      className="calendar-gap-segment"
      aria-hidden="true"
    />
  )
}

type BlockDetailPanelProps = {
  block: DateBlock
  events: TimelineEvent[]
  onClose: () => void
}

export function BlockDetailPanel({ block, events, onClose }: BlockDetailPanelProps) {
  const relevant = useMemo(() => {
    return events.filter((e) => {
      const b = e.dateBlock
      return b.startDate <= block.endDate && b.endDate >= block.startDate
    })
  }, [block, events])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center">
      <div className="max-h-[80vh] w-full max-w-lg overflow-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">Pricing history</h3>
            <p className="text-sm text-[var(--ink-soft)]">
              {block.startDate} → {block.endDate}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2 py-1 text-sm text-[var(--ink-soft)] hover:bg-black/5"
          >
            Close
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-[var(--line)] p-3">
          <div className="text-sm text-[var(--ink-soft)]">Current</div>
          <div className="text-base font-semibold">
            {!block.available
              ? 'Not available'
              : block.price != null
                ? `$${block.price} / night`
                : '—'}
          </div>
        </div>

        {relevant.length === 0 ? (
          <p className="text-sm text-[var(--ink-soft)]">
            No recorded changes for this date range yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {relevant.map((event) => (
              <li
                key={`${event.observedAt}-${event.dateBlock.id}`}
                className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm"
              >
                <div className="font-medium">
                  {new Date(event.observedAt).toLocaleString()}
                </div>
                <div className="text-[var(--ink-soft)]">
                  {event.dateBlock.startDate} → {event.dateBlock.endDate}:{' '}
                  {!event.dateBlock.available
                    ? 'Not available'
                    : event.dateBlock.price != null
                      ? `$${event.dateBlock.price} / night`
                      : '—'}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

// Keep DateBlockCell export for any legacy usage — delegate to segment styling.
type DateBlockCellProps = {
  block: DateBlock
  selected: boolean
  onSelect: () => void
}

export function DateBlockCell({ block, selected, onSelect }: DateBlockCellProps) {
  const nights =
    Math.round(
      (Date.parse(`${block.endDate}T00:00:00.000Z`) -
        Date.parse(`${block.startDate}T00:00:00.000Z`)) /
        86_400_000,
    ) + 1

  return (
    <CalendarBlockSegment
      segment={{
        kind: 'block',
        block,
        nights: Math.max(1, nights),
        key: block.id,
      }}
      selected={selected}
      onSelect={onSelect}
    />
  )
}
