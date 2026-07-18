import { prisma } from '../db'

export type JobLogLine = {
  ts: string
  level: 'info' | 'error'
  message: string
}

const MAX_LINES_PER_JOB = 500
const MAX_JOBS = 100

const logsByJobId = new Map<string, JobLogLine[]>()
const seqByJobId = new Map<string, number>()

function trimJobMap() {
  if (logsByJobId.size <= MAX_JOBS) return
  const oldest = [...logsByJobId.keys()][0]
  if (oldest) {
    logsByJobId.delete(oldest)
    seqByJobId.delete(oldest)
  }
}

export function appendJobLog(
  jobId: string,
  message: string,
  level: JobLogLine['level'] = 'info',
) {
  const lines = logsByJobId.get(jobId) ?? []
  const line: JobLogLine = {
    ts: new Date().toISOString(),
    level,
    message,
  }
  lines.push(line)
  if (lines.length > MAX_LINES_PER_JOB) {
    lines.splice(0, lines.length - MAX_LINES_PER_JOB)
  }
  logsByJobId.set(jobId, lines)
  trimJobMap()

  const seq = seqByJobId.get(jobId) ?? 0
  seqByJobId.set(jobId, seq + 1)

  void prisma.jobLogEntry
    .create({
      data: {
        jobId,
        seq,
        ts: new Date(line.ts),
        level: line.level,
        message: line.message,
      },
    })
    .catch(() => {
      // DB logging is best-effort; in-memory logs still work in-process.
    })
}

function sliceLines(lines: JobLogLine[], after: number) {
  const safeAfter = Math.max(0, Math.min(after, lines.length))
  return {
    lines: lines.slice(safeAfter),
    nextCursor: lines.length,
    total: lines.length,
  }
}

export async function getJobLogs(jobId: string, after = 0) {
  const memoryLines = logsByJobId.get(jobId) ?? []
  if (memoryLines.length > 0) {
    return {
      ...sliceLines(memoryLines, after),
      persisted: false,
    }
  }

  try {
    const rows = await prisma.jobLogEntry.findMany({
      where: { jobId },
      orderBy: { seq: 'asc' },
    })
    const lines: JobLogLine[] = rows.map((row) => ({
      ts: row.ts.toISOString(),
      level: row.level === 'error' ? 'error' : 'info',
      message: row.message,
    }))

    return {
      ...sliceLines(lines, after),
      persisted: true,
    }
  } catch {
    return {
      ...sliceLines([], after),
      persisted: false,
    }
  }
}
