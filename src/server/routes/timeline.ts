import { Hono } from 'hono'
import { prisma } from '../db'
import {
  buildTimeline,
  parseDateOnly,
  toDateBlock,
  toDateOnlyString,
} from '../timeline'

export const timelineRoutes = new Hono()

timelineRoutes.get('/:id', async (c) => {
  const id = c.req.param('id')
  const startDateRaw = c.req.query('startDate') ?? toDateOnlyString(new Date())

  const listing = await prisma.listing.findUnique({ where: { id } })
  if (!listing) return c.notFound()

  let startDate: Date
  try {
    startDate = parseDateOnly(startDateRaw)
  } catch {
    return c.text('Invalid startDate', 400)
  }

  const snapshots = await prisma.snapshot.findMany({
    where: { listingId: id },
    orderBy: { observedAt: 'asc' },
    include: { calendarBlocks: true },
  })

  const timeline = buildTimeline({
    startDate,
    snapshots: snapshots.map((s) => ({
      observedAt: s.observedAt,
      blocks: s.calendarBlocks.map(toDateBlock),
    })),
  })

  return c.json({ timeline })
})
