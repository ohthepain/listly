import { Hono } from 'hono'
import { getBoss } from '../jobs/boss'
import { SCRAPE_LISTINGS_QUEUE } from '../jobs/scrape'
import type { ScrapeListingsPayload } from '../jobs/scrape'
import { enqueueScrapeListings } from '../jobs/queue'
import { prisma } from '../db'
import type { ScrapeStatus } from '../../types/api'

export const adminRoutes = new Hono()

const MAX_JOBS = 500
const SUPPORTED_JOB_QUEUES = [SCRAPE_LISTINGS_QUEUE] as const
type SupportedJobQueue = (typeof SUPPORTED_JOB_QUEUES)[number]

adminRoutes.get('/pgboss/jobs', async (c) => {
  const boss = await getBoss()
  const requestedQueue = c.req.query('queue')?.trim()
  const queueName: SupportedJobQueue = SUPPORTED_JOB_QUEUES.includes(
    requestedQueue as SupportedJobQueue,
  )
    ? (requestedQueue as SupportedJobQueue)
    : SCRAPE_LISTINGS_QUEUE

  const [statsRows, jobs] = await Promise.all([
    boss.getQueueStats(queueName),
    boss.findJobs<ScrapeListingsPayload>(queueName, {}),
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
      createdOn: j.createdOn.toISOString(),
      startedOn: j.startedOn.toISOString(),
      completedOn: j.completedOn ? j.completedOn.toISOString() : null,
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
  const id = await enqueueScrapeListings({ dryRun })
  return c.json({ ok: true, jobId: id, queued: true, dryRun }, 202)
})

adminRoutes.get('/scrape/status', async (c) => {
  const boss = await getBoss()
  const [statsRows, jobs, latestSnapshot] = await Promise.all([
    boss.getQueueStats(SCRAPE_LISTINGS_QUEUE),
    boss.findJobs<ScrapeListingsPayload>(SCRAPE_LISTINGS_QUEUE, {}),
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

  const status: ScrapeStatus = {
    lastCompletedAt,
    lastJobState: jobs[0]?.state ?? null,
    queuedCount: stats?.queuedCount ?? 0,
    activeCount: stats?.activeCount ?? 0,
    isUpToDate:
      lastScrapedToday &&
      (stats?.activeCount ?? 0) === 0 &&
      (stats?.queuedCount ?? 0) === 0,
  }

  return c.json(status)
})
