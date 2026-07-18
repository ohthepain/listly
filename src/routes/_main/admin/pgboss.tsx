import { Link, createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'

const QUEUE_OPTIONS = ['scrape_listings'] as const
type QueueName = (typeof QUEUE_OPTIONS)[number]

type JobRow = {
  id: string
  state: string
  data: { dryRun?: boolean }
  retryCount: number
  retryLimit: number
  createdOn: string
  completedOn: string | null
  output?: Record<string, unknown>
}

type JobsPayload = {
  queue: QueueName
  stats: {
    deferredCount: number
    queuedCount: number
    activeCount: number
    totalCount: number
  }
  jobs: JobRow[]
}

export const Route = createFileRoute('/_main/admin/pgboss')({
  component: PgBossPage,
})

function PgBossPage() {
  const [data, setData] = useState<JobsPayload | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [enqueueing, setEnqueueing] = useState(false)

  const load = useCallback(async () => {
    setErr(null)
    setLoading(true)
    try {
      const r = await fetch('/api/admin/pgboss/jobs?queue=scrape_listings')
      if (!r.ok) throw new Error(await r.text())
      setData((await r.json()) as JobsPayload)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  const enqueue = useCallback(async (dryRun: boolean) => {
    setEnqueueing(true)
    setErr(null)
    try {
      const r = await fetch('/api/admin/pgboss/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun }),
      })
      if (!r.ok) throw new Error(await r.text())
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Queue request failed')
    } finally {
      setEnqueueing(false)
    }
  }, [load])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <main className="mx-auto max-w-5xl p-8">
      <p className="mb-2 text-sm">
        <Link to="/admin" className="underline">
          ← Admin
        </Link>
      </p>
      <h1 className="text-2xl font-bold">pg-boss jobs</h1>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          Refresh
        </button>
        <button
          type="button"
          disabled={enqueueing}
          onClick={() => void enqueue(false)}
          className="rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          Queue scrape
        </button>
        <button
          type="button"
          disabled={enqueueing}
          onClick={() => void enqueue(true)}
          className="rounded-lg border px-3 py-2 text-sm disabled:opacity-60"
        >
          Dry run
        </button>
      </div>

      {loading && <p className="mt-4 text-sm text-[var(--ink-soft)]">Loading…</p>}
      {err && <p className="mt-4 text-sm text-red-600">{err}</p>}

      {data && (
        <div className="mt-6">
          <p className="text-sm text-[var(--ink-soft)]">
            queued: {data.stats.queuedCount} · active: {data.stats.activeCount}{' '}
            · deferred: {data.stats.deferredCount}
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b text-[var(--ink-soft)]">
                  <th className="py-2 pr-3">State</th>
                  <th className="py-2 pr-3">Dry run</th>
                  <th className="py-2 pr-3">Job id</th>
                  <th className="py-2 pr-3">Retries</th>
                  <th className="py-2 pr-3">Created</th>
                  <th className="py-2">Completed</th>
                </tr>
              </thead>
              <tbody>
                {data.jobs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-4 text-[var(--ink-soft)]">
                      No jobs yet.
                    </td>
                  </tr>
                )}
                {data.jobs.map((j) => (
                  <tr key={j.id} className="border-b border-[var(--line)]">
                    <td className="py-2 pr-3 font-mono text-xs">{j.state}</td>
                    <td className="py-2 pr-3">{j.data.dryRun ? 'yes' : 'no'}</td>
                    <td className="max-w-[12rem] truncate py-2 pr-3 font-mono text-xs">
                      {j.id}
                    </td>
                    <td className="py-2 pr-3">
                      {j.retryCount}/{j.retryLimit}
                    </td>
                    <td className="py-2 pr-3 text-xs">{j.createdOn}</td>
                    <td className="py-2 text-xs text-[var(--ink-soft)]">
                      {j.completedOn ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  )
}
