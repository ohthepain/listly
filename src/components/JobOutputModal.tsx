import { useCallback, useEffect, useRef, useState } from 'react'

type JobLogLine = {
  ts: string
  level: 'info' | 'error'
  message: string
}

type JobDetail = {
  id: string
  state: string
  data: Record<string, unknown>
  retryCount: number
  retryLimit: number
  createdOn: string
  startedOn: string
  completedOn: string | null
  output?: Record<string, unknown>
}

type JobDetailPayload = {
  job: JobDetail
  logs: JobLogLine[]
  nextCursor: number
  totalLogLines: number
  logsInProcessOnly: boolean
}

type DiscoverNearbyOutput = {
  discoveredCount?: number
  newCount?: number
  updatedCount?: number
  scrapedOk?: number
  scrapedFailed?: number
  radiusKm?: number
  seedTitle?: string
  searchModes?: string[]
}

function formatDiscoverSummary(output: DiscoverNearbyOutput) {
  const parts: string[] = []
  if (output.seedTitle) {
    parts.push(`Seed: ${output.seedTitle}`)
  }
  if (output.radiusKm != null) {
    parts.push(
      `Radius: ${output.radiusKm}km (~${(output.radiusKm / 1.609).toFixed(1)} mi)`,
    )
  }
  if (output.searchModes?.length) {
    parts.push(`Search: ${output.searchModes.join(', ')}`)
  }
  if (output.discoveredCount != null) {
    parts.push(`${output.discoveredCount} candidate(s) found`)
  }
  if (output.newCount != null || output.updatedCount != null) {
    parts.push(
      `${output.newCount ?? 0} new, ${output.updatedCount ?? 0} updated`,
    )
  }
  if (output.scrapedOk != null) {
    parts.push(
      `${output.scrapedOk} scraped OK${output.scrapedFailed ? `, ${output.scrapedFailed} failed` : ''}`,
    )
  }
  return parts.join(' · ')
}

function isDiscoverNearbyOutput(
  output: Record<string, unknown>,
): output is DiscoverNearbyOutput {
  return 'discoveredCount' in output || 'seedListingId' in output
}

type JobOutputModalProps = {
  jobId: string
  queue?: string
  onClose: () => void
  onCancelled?: () => void
}

const ACTIVE_STATES = new Set(['created', 'retry', 'active'])
const CANCELLABLE_STATES = ACTIVE_STATES

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString()
}

export function JobOutputModal({
  jobId,
  queue = 'scrape_listings',
  onClose,
  onCancelled,
}: JobOutputModalProps) {
  const [job, setJob] = useState<JobDetail | null>(null)
  const [logs, setLogs] = useState<JobLogLine[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [logsInProcessOnly, setLogsInProcessOnly] = useState(true)
  const logRef = useRef<HTMLPreElement>(null)
  const cursorRef = useRef(0)

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({
        queue,
        after: String(cursorRef.current),
      })
      const r = await fetch(`/api/admin/pgboss/jobs/${jobId}?${q}`)
      if (!r.ok) throw new Error(await r.text())
      const data = (await r.json()) as JobDetailPayload
      setJob(data.job)
      setLogsInProcessOnly(data.logsInProcessOnly)
      if (data.logs.length > 0) {
        setLogs((prev) => [...prev, ...data.logs])
      }
      cursorRef.current = data.nextCursor
      setErr(null)
      return data.job.state
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load job output')
      return null
    }
  }, [jobId, queue])

  const cancelJob = useCallback(async () => {
    if (!job || !CANCELLABLE_STATES.has(job.state)) return
    if (
      !window.confirm(
        'Cancel this job? It will be marked cancelled in pg-boss. A running scrape may keep going until the worker finishes or you restart the dev server.',
      )
    ) {
      return
    }

    setCancelling(true)
    setErr(null)
    try {
      const q = new URLSearchParams({ queue })
      const r = await fetch(
        `/api/admin/pgboss/jobs/${jobId}/cancel?${q}`,
        { method: 'POST' },
      )
      if (!r.ok) {
        const body = (await r.json().catch(() => null)) as
          | { error?: string }
          | null
        throw new Error(body?.error ?? (await r.text()))
      }
      await load()
      onCancelled?.()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to cancel job')
    } finally {
      setCancelling(false)
    }
  }, [job, jobId, load, onCancelled, queue])

  useEffect(() => {
    cursorRef.current = 0
    setLogs([])
    setJob(null)
    setErr(null)
    void load()
  }, [load])

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setInterval> | null = null

    const poll = async () => {
      const state = await load()
      if (cancelled) return
      if (state && !ACTIVE_STATES.has(state)) {
        if (timer) clearInterval(timer)
      }
    }

    timer = setInterval(() => {
      void poll()
    }, 1000)

    return () => {
      cancelled = true
      if (timer) clearInterval(timer)
    }
  }, [load])

  useEffect(() => {
    const el = logRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [logs])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="job-output-title"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] px-5 py-4">
          <div className="min-w-0">
            <h2 id="job-output-title" className="text-lg font-semibold">
              Job output
            </h2>
            <p className="mt-1 truncate font-mono text-xs text-[var(--ink-soft)]">
              {jobId}
            </p>
            {job ? (
              <p className="mt-2 text-sm text-[var(--ink-soft)]">
                State:{' '}
                <span className="font-medium text-[var(--ink)]">{job.state}</span>
                {job.completedOn ? ` · completed ${job.completedOn}` : null}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {job && CANCELLABLE_STATES.has(job.state) ? (
              <button
                type="button"
                disabled={cancelling}
                onClick={() => void cancelJob()}
                className="rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-700 disabled:opacity-60"
              >
                {cancelling ? 'Cancelling…' : 'Cancel job'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-3 py-1.5 text-sm"
            >
              Close
            </button>
          </div>
        </div>

        {logsInProcessOnly ? (
          <p className="border-b border-[var(--line)] bg-[var(--surface)] px-5 py-2 text-xs text-[var(--ink-soft)]">
            Live logs are kept in the dev server process memory. If you run a
            separate worker, logs are persisted to the database and will still
            appear here after the job finishes.
          </p>
        ) : (
          <p className="border-b border-[var(--line)] bg-[var(--surface)] px-5 py-2 text-xs text-[var(--ink-soft)]">
            Loaded persisted job logs from the database.
          </p>
        )}

        {err ? (
          <p className="px-5 py-3 text-sm text-red-600">{err}</p>
        ) : null}

        <pre
          ref={logRef}
          className="min-h-[240px] flex-1 overflow-auto bg-[#111] px-5 py-4 font-mono text-xs leading-5 text-[#d4ffd4]"
        >
          {logs.length === 0 ? (
            <span className="text-[#888]">Waiting for job output…</span>
          ) : (
            logs.map((line, index) => (
              <div
                key={`${line.ts}-${index}`}
                className={line.level === 'error' ? 'text-[#ffb4b4]' : undefined}
              >
                [{formatTime(line.ts)}] {line.message}
              </div>
            ))
          )}
        </pre>

        {job?.output && isDiscoverNearbyOutput(job.output) ? (
          <div className="border-b border-[var(--line)] bg-[var(--surface)] px-5 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
              Comp discovery summary
            </p>
            <p className="mt-1 text-sm text-[var(--ink)]">
              {formatDiscoverSummary(job.output)}
            </p>
          </div>
        ) : null}

        {job?.output ? (
          <div className="max-h-48 overflow-auto border-t border-[var(--line)] px-5 py-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
              Final output
            </p>
            <pre className="font-mono text-xs text-[var(--ink-soft)]">
              {JSON.stringify(job.output, null, 2)}
            </pre>
          </div>
        ) : null}
      </div>
    </div>
  )
}
