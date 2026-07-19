import { Link, createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { JobOutputModal } from '../../../components/JobOutputModal'

const QUEUE_OPTIONS = ['scrape_listings', 'discover_nearby_listings'] as const
type QueueName = (typeof QUEUE_OPTIONS)[number]

type JobRow = {
  id: string
  state: string
  data: {
    dryRun?: boolean
    airbnbIds?: string[]
    seedListingId?: string
    radiusKm?: number
  }
  retryCount: number
  retryLimit: number
  createdOn: string
  startedOn: string | null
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

const CANCELLABLE_STATES = new Set(['created', 'retry', 'active'])

function PgBossPage() {
  const [selectedQueue, setSelectedQueue] =
    useState<QueueName>('scrape_listings')
  const [data, setData] = useState<JobsPayload | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [enqueueing, setEnqueueing] = useState(false)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setErr(null)
    setLoading(true)
    try {
      const r = await fetch(
        `/api/admin/pgboss/jobs?queue=${encodeURIComponent(selectedQueue)}`,
      )
      if (!r.ok) throw new Error(await r.text())
      setData((await r.json()) as JobsPayload)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [selectedQueue])

  const enqueue = useCallback(
    async (dryRun: boolean) => {
      setEnqueueing(true)
      setErr(null)
      try {
        const r = await fetch('/api/admin/pgboss/scrape', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dryRun }),
        })
        if (!r.ok) throw new Error(await r.text())
        const body = (await r.json()) as { jobId?: string }
        await load()
        if (body.jobId) setSelectedJobId(body.jobId)
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Queue request failed')
      } finally {
        setEnqueueing(false)
      }
    },
    [load],
  )

  const cancelJob = useCallback(
    async (jobId: string) => {
      if (
        !window.confirm(
          'Cancel this job? It will be marked cancelled in pg-boss.',
        )
      ) {
        return
      }

      setCancellingId(jobId)
      setErr(null)
      try {
        const r = await fetch(
          `/api/admin/pgboss/jobs/${jobId}/cancel?queue=${encodeURIComponent(selectedQueue)}`,
          { method: 'POST' },
        )
        if (!r.ok) {
          const body = (await r.json().catch(() => null)) as
            | { error?: string }
            | null
          throw new Error(body?.error ?? (await r.text()))
        }
        await load()
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Cancel request failed')
      } finally {
        setCancellingId(null)
      }
    },
    [load, selectedQueue],
  )

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!selectedJobId) return
    const timer = setInterval(() => {
      void load()
    }, 3000)
    return () => clearInterval(timer)
  }, [selectedJobId, load])

  return (
    <main className="mx-auto max-w-5xl p-8">
      <p className="mb-2 text-sm">
        <Link to="/admin" className="underline">
          ← Admin
        </Link>
      </p>
      <h1 className="text-2xl font-bold">pg-boss jobs</h1>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          Queue
          <select
            value={selectedQueue}
            onChange={(e) => setSelectedQueue(e.target.value as QueueName)}
            className="rounded-lg border px-2 py-1.5"
          >
            {QUEUE_OPTIONS.map((queue) => (
              <option key={queue} value={queue}>
                {queue}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          Refresh
        </button>
        <button
          type="button"
          disabled={enqueueing || selectedQueue !== 'scrape_listings'}
          onClick={() => void enqueue(false)}
          className="rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          Queue scrape
        </button>
        <button
          type="button"
          disabled={enqueueing || selectedQueue !== 'scrape_listings'}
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
          <p className="mt-1 text-xs text-[var(--ink-soft)]">
            Click a job row to open live output.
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
                  <th className="py-2 pr-3">Completed</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.jobs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-4 text-[var(--ink-soft)]">
                      No jobs yet.
                    </td>
                  </tr>
                )}
                {data.jobs.map((j) => (
                  <tr
                    key={j.id}
                    className="cursor-pointer border-b border-[var(--line)] hover:bg-[var(--surface)]"
                    onClick={() => setSelectedJobId(j.id)}
                  >
                    <td className="py-2 pr-3 font-mono text-xs">{j.state}</td>
                    <td className="py-2 pr-3">{j.data.dryRun ? 'yes' : 'no'}</td>
                    <td className="max-w-[12rem] truncate py-2 pr-3 font-mono text-xs">
                      {j.id}
                    </td>
                    <td className="py-2 pr-3">
                      {j.retryCount}/{j.retryLimit}
                    </td>
                    <td className="py-2 pr-3 text-xs">{j.createdOn}</td>
                    <td className="py-2 pr-3 text-xs text-[var(--ink-soft)]">
                      {j.completedOn ?? '—'}
                    </td>
                    <td className="py-2">
                      {CANCELLABLE_STATES.has(j.state) ? (
                        <button
                          type="button"
                          disabled={cancellingId === j.id}
                          onClick={(e) => {
                            e.stopPropagation()
                            void cancelJob(j.id)
                          }}
                          className="rounded border border-red-200 px-2 py-1 text-xs text-red-700 disabled:opacity-60"
                        >
                          {cancellingId === j.id ? '…' : 'Cancel'}
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--ink-soft)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedJobId ? (
        <JobOutputModal
          jobId={selectedJobId}
          queue={selectedQueue}
          onClose={() => setSelectedJobId(null)}
          onCancelled={() => void load()}
        />
      ) : null}
    </main>
  )
}
