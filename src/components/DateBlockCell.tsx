import { useMemo } from 'react'
import type { DateBlock, TimelineEvent } from '../types/api'

type DateBlockCellProps = {
  block: DateBlock
  selected: boolean
  onSelect: () => void
}

function formatBlockDates(block: DateBlock): string {
  if (block.startDate === block.endDate) return block.startDate.slice(5)
  return `${block.startDate.slice(5)} – ${block.endDate.slice(5)}`
}

export function DateBlockCell({ block, selected, onSelect }: DateBlockCellProps) {
  const unavailable = !block.available
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`date-block text-left ${unavailable ? 'unavailable' : ''} ${selected ? 'selected' : ''}`}
    >
      <div className="text-[11px] text-[var(--ink-soft)]">{formatBlockDates(block)}</div>
      <div className="mt-1 text-sm font-semibold">
        {unavailable ? 'Not available' : block.price != null ? `$${block.price}` : '—'}
      </div>
      {!unavailable && block.price != null && (
        <div className="text-[11px] text-[var(--ink-soft)]">per night</div>
      )}
    </button>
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
