import { Link, createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { JobOutputModal } from '../../../components/JobOutputModal'
import type { ScrapeStatus } from '../../../types/api'

type NightlyJob = {
  id: string
  queue: string
  name: string
  description: string
  cron: string
  timezone: string
}

type NightlyJobsPayload = {
  jobs: NightlyJob[]
  status: ScrapeStatus
}

export const Route = createFileRoute('/_main/admin/nightly-jobs')({
  component: NightlyJobsPage,
})

function formatCron(cron: string, timezone: string): string {
  return `${cron} (${timezone})`
}

function statusLabel(status: ScrapeStatus): string {
  if (status.isUpToDate) return 'Up to date for today'
  if (status.activeCount > 0) return 'Scrape running'
  if (status.queuedCount > 0) return 'Scrape queued'
  return 'May be stale'
}

function NightlyJobsPage() {
  const [data, setData] = useState<NightlyJobsPayload | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [runningJobId, setRunningJobId] = useState<string | null>(null)
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null)
  const [selectedQueue, setSelectedQueue] = useState<string>('scrape_listings')

  const load = useCallback(async () => {
    setErr(null)
    setLoading(true)
    try {
      const r = await fetch('/api/admin/nightly-jobs')
      if (!r.ok) throw new Error(await r.text())
      setData((await r.json()) as NightlyJobsPayload)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Request failed')
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  const runJob = useCallback(
    async (job: NightlyJob, dryRun: boolean) => {
      setRunningJobId(job.id)
      setErr(null)
      try {
        const r = await fetch(`/api/admin/nightly-jobs/${job.id}/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dryRun }),
        })
        if (!r.ok) throw new Error(await r.text())
        const body = (await r.json()) as { jobId?: string }
        setSelectedQueue(job.queue)
        await load()
        if (body.jobId) setSelectedJobId(body.jobId)
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Failed to queue job')
      } finally {
        setRunningJobId(null)
      }
    },
    [load],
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
    <main className="mx-auto max-w-3xl p-8">
      <p className="mb-2 text-sm">
        <Link to="/admin" className="underline">
          ← Admin
        </Link>
      </p>
      <h1 className="text-2xl font-bold">Nightly jobs</h1>
      <p className="mt-2 text-sm text-[var(--ink-soft)]">
        Manually run scheduled background jobs. Requires the pg-boss worker to be
        running.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          Refresh
        </button>
        <Link
          to="/admin/pgboss"
          className="rounded-lg border px-3 py-2 text-sm underline"
        >
          All pg-boss jobs
        </Link>
      </div>

      {loading && !data && (
        <p className="mt-4 text-sm text-[var(--ink-soft)]">Loading…</p>
      )}
      {err && <p className="mt-4 text-sm text-red-600">{err}</p>}

      {data && (
        <div className="mt-6 space-y-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm">
            <p className="font-medium">Queue status</p>
            <p className="mt-1 text-[var(--ink-soft)]">{statusLabel(data.status)}</p>
            <p className="mt-1 text-xs text-[var(--ink-soft)]">
              queued: {data.status.queuedCount} · active: {data.status.activeCount}
              {data.status.lastCompletedAt
                ? ` · last completed ${data.status.lastCompletedAt}`
                : ''}
            </p>
          </div>

          {data.jobs.map((job) => {
            const running = runningJobId === job.id
            return (
              <section
                key={job.id}
                className="rounded-xl border border-[var(--line)] bg-white p-5"
              >
                <h2 className="text-lg font-semibold">{job.name}</h2>
                <p className="mt-2 text-sm text-[var(--ink-soft)]">{job.description}</p>
                <p className="mt-3 text-xs text-[var(--ink-soft)]">
                  Scheduled: {formatCron(job.cron, job.timezone)}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => void runJob(job, false)}
                    className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                  >
                    {running ? 'Queuing…' : 'Run now'}
                  </button>
                  <button
                    type="button"
                    disabled={running}
                    onClick={() => void runJob(job, true)}
                    className="rounded-lg border px-4 py-2 text-sm disabled:opacity-60"
                  >
                    Dry run
                  </button>
                </div>
              </section>
            )
          })}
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
