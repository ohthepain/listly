import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { ScrapeStatus } from '../types/api'
import { fetchScrapeStatus } from '../lib/api'

export function ScrapeStatusBadge() {
  const [status, setStatus] = useState<ScrapeStatus | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = () => {
      fetchScrapeStatus()
        .then((s) => {
          if (!cancelled) setStatus(s)
        })
        .catch(() => {
          if (!cancelled) setStatus(null)
        })
    }
    load()
    const id = setInterval(load, 30_000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  if (!status) return null

  return (
    <div className="flex items-center gap-2 text-xs text-[var(--ink-soft)]">
      <span
        className={`inline-block h-2 w-2 rounded-full ${status.isUpToDate ? 'bg-green-500' : status.activeCount > 0 ? 'bg-amber-500' : 'bg-gray-400'}`}
      />
      {status.isUpToDate
        ? 'Data up to date'
        : status.activeCount > 0
          ? 'Scrape running…'
          : status.queuedCount > 0
            ? 'Scrape queued'
            : 'Data may be stale'}
      <Link to="/admin/pgboss" className="underline">
        Jobs
      </Link>
    </div>
  )
}
