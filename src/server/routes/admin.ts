import { Hono } from 'hono'
import { getBoss } from '../jobs/boss'
import { appendJobLog, getJobLogs } from '../jobs/job-log'
import { DISCOVER_NEARBY_QUEUE } from '../jobs/discover-nearby'
import { SCRAPE_LISTINGS_QUEUE } from '../jobs/scrape'
import {
  enqueueDiscoverNearby,
  enqueueScrapeListings,
  NIGHTLY_SCRAPE_CRON,
  NIGHTLY_SCRAPE_TIMEZONE,
} from '../jobs/queue'
import { prisma } from '../db'
import type { ScrapeStatus } from '../../types/api'
import { adminDbRoutes } from './admin-db'

export const adminRoutes = new Hono()

const MAX_JOBS = 500
const SUPPORTED_JOB_QUEUES = [SCRAPE_LISTINGS_QUEUE, DISCOVER_NEARBY_QUEUE] as const
type SupportedJobQueue = (typeof SUPPORTED_JOB_QUEUES)[number]

function resolveQueueName(requested?: string): SupportedJobQueue {
  return SUPPORTED_JOB_QUEUES.includes(requested as SupportedJobQueue)
    ? (requested as SupportedJobQueue)
    : SCRAPE_LISTINGS_QUEUE
}

function serializeJobTimestamps(job: {
  createdOn: Date
  startedOn: Date | null
  completedOn: Date | null
}) {
  return {
    createdOn: job.createdOn.toISOString(),
    startedOn: job.startedOn ? job.startedOn.toISOString() : null,
    completedOn: job.completedOn ? job.completedOn.toISOString() : null,
  }
}

adminRoutes.get('/pgboss/jobs', async (c) => {
  const boss = await getBoss()
  const queueName = resolveQueueName(c.req.query('queue')?.trim())

  const [statsRows, jobs] = await Promise.all([
    boss.getQueueStats(queueName),
    boss.findJobs(queueName, {}),
  ])
  const stats = statsRows[0]

  const sorted = [...jobs].sort(
    (a, b) => new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime(),
  )
  const slice = sorted.slice(0, MAX_JOBS)

  return c.json({
    queue: queueName,
    queues: SUPPORTED_JOB_QUEUES,
    stats: stats
      ? {
          name: stats.name,
          deferredCount: stats.deferredCount,
          queuedCount: stats.queuedCount,
          activeCount: stats.activeCount,
          totalCount: stats.totalCount,
        }
      : {
          name: queueName,
          deferredCount: 0,
          queuedCount: 0,
          activeCount: 0,
          totalCount: 0,
        },
    jobCount: jobs.length,
    jobsReturned: slice.length,
    jobs: slice.map((j) => ({
      id: j.id,
      name: j.name,
      state: j.state,
      data: j.data,
      retryCount: j.retryCount,
      retryLimit: j.retryLimit,
      ...serializeJobTimestamps(j),
      output: j.output,
    })),
  })
})

adminRoutes.post('/pgboss/scrape', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const dryRun =
    typeof body === 'object' &&
    body !== null &&
    !Array.isArray(body) &&
    (body as Record<string, unknown>).dryRun === true
  const id = await enqueueScrapeListings({ dryRun, manual: true })
  return c.json({ ok: true, jobId: id, queued: true, dryRun }, 202)
})

adminRoutes.post('/pgboss/discover-nearby', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const record =
    typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {}
  const seedListingId =
    typeof record.seedListingId === 'string' ? record.seedListingId.trim() : ''
  if (!seedListingId) {
    return c.text('seedListingId is required', 400)
  }

  const dryRun = record.dryRun === true
  const radiusKm =
    typeof record.radiusKm === 'number' ? record.radiusKm : undefined
  const id = await enqueueDiscoverNearby({
    seedListingId,
    radiusKm,
    dryRun,
  })
  return c.json({ ok: true, jobId: id, queued: true, dryRun }, 202)
})

adminRoutes.post('/pgboss/jobs/:id/cancel', async (c) => {
  const id = c.req.param('id')
  const queueName = resolveQueueName(c.req.query('queue')?.trim())

  const boss = await getBoss()
  const job = await boss.getJobById(queueName, id)
  if (!job) return c.notFound()

  const cancellable = new Set(['created', 'retry', 'active'])
  if (!cancellable.has(job.state)) {
    return c.json(
      { ok: false, error: `Job is ${job.state} and cannot be cancelled` },
      409,
    )
  }

  try {
    await boss.cancel(queueName, id)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    return c.json({ ok: false, error: message }, 500)
  }

  appendJobLog(id, 'Job cancelled from admin', 'error')

  const updated = await boss.getJobById(queueName, id)
  return c.json({
    ok: true,
    job: updated
      ? {
          id: updated.id,
          state: updated.state,
          completedOn: updated.completedOn
            ? updated.completedOn.toISOString()
            : null,
        }
      : { id, state: 'cancelled', completedOn: new Date().toISOString() },
  })
})

adminRoutes.get('/pgboss/jobs/:id', async (c) => {
  const id = c.req.param('id')
  const queueName = resolveQueueName(c.req.query('queue')?.trim())

  const boss = await getBoss()
  const job = await boss.getJobById(queueName, id)
  if (!job) return c.notFound()

  const after = Number(c.req.query('after') ?? 0)
  const logSlice = await getJobLogs(id, Number.isFinite(after) ? after : 0)

  return c.json({
    queue: queueName,
    job: {
      id: job.id,
      name: job.name,
      state: job.state,
      data: job.data,
      retryCount: job.retryCount,
      retryLimit: job.retryLimit,
      ...serializeJobTimestamps(job),
      output: job.output,
    },
    logs: logSlice.lines,
    nextCursor: logSlice.nextCursor,
    totalLogLines: logSlice.total,
    logsInProcessOnly: !logSlice.persisted,
  })
})

const NIGHTLY_JOBS = [
  {
    id: 'scrape_listings',
    queue: SCRAPE_LISTINGS_QUEUE,
    name: 'Scrape all listings',
    description:
      'Scrapes every enabled scrape target and persists calendar snapshots. Same job that runs on the nightly schedule.',
    cron: NIGHTLY_SCRAPE_CRON,
    timezone: NIGHTLY_SCRAPE_TIMEZONE,
  },
] as const

async function scrapeStatusPayload(): Promise<ScrapeStatus> {
  const boss = await getBoss()
  const [statsRows, jobs, latestSnapshot] = await Promise.all([
    boss.getQueueStats(SCRAPE_LISTINGS_QUEUE),
    boss.findJobs(SCRAPE_LISTINGS_QUEUE, {}),
    prisma.snapshot.findFirst({ orderBy: { observedAt: 'desc' } }),
  ])
  const stats = statsRows[0]

  const completed = jobs
    .filter((j) => j.state === 'completed')
    .sort(
      (a, b) =>
        new Date(b.completedOn ?? 0).getTime() -
        new Date(a.completedOn ?? 0).getTime(),
    )
  const lastCompleted = completed[0]
  const lastCompletedAt = lastCompleted?.completedOn?.toISOString() ?? null

  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const lastScrapedToday =
    latestSnapshot != null && latestSnapshot.observedAt >= today

  return {
    lastCompletedAt,
    lastJobState: jobs[0]?.state ?? null,
    queuedCount: stats?.queuedCount ?? 0,
    activeCount: stats?.activeCount ?? 0,
    isUpToDate:
      lastScrapedToday &&
      (stats?.activeCount ?? 0) === 0 &&
      (stats?.queuedCount ?? 0) === 0,
  }
}

adminRoutes.get('/scrape/status', async (c) => {
  return c.json(await scrapeStatusPayload())
})

adminRoutes.get('/nightly-jobs', async (c) => {
  const status = await scrapeStatusPayload()
  return c.json({ jobs: NIGHTLY_JOBS, status })
})

adminRoutes.post('/nightly-jobs/:jobId/run', async (c) => {
  const jobId = c.req.param('jobId')
  if (jobId !== 'scrape_listings') return c.notFound()

  const body = await c.req.json().catch(() => ({}))
  const dryRun =
    typeof body === 'object' &&
    body !== null &&
    !Array.isArray(body) &&
    (body as Record<string, unknown>).dryRun === true

  const queuedJobId = await enqueueScrapeListings({ dryRun, manual: true })
  return c.json({ ok: true, jobId: queuedJobId, queued: true, dryRun }, 202)
})

adminRoutes.route('/db', adminDbRoutes)
