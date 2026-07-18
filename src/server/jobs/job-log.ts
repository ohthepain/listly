export type JobLogLine = {
  ts: string
  level: 'info' | 'error'
  message: string
}

const MAX_LINES_PER_JOB = 500
const MAX_JOBS = 100

const logsByJobId = new Map<string, JobLogLine[]>()

function trimJobMap() {
  if (logsByJobId.size <= MAX_JOBS) return
  const oldest = [...logsByJobId.keys()][0]
  if (oldest) logsByJobId.delete(oldest)
}

export function appendJobLog(
  jobId: string,
  message: string,
  level: JobLogLine['level'] = 'info',
) {
  const lines = logsByJobId.get(jobId) ?? []
  lines.push({
    ts: new Date().toISOString(),
    level,
    message,
  })
  if (lines.length > MAX_LINES_PER_JOB) {
    lines.splice(0, lines.length - MAX_LINES_PER_JOB)
  }
  logsByJobId.set(jobId, lines)
  trimJobMap()
}

export function getJobLogs(jobId: string, after = 0) {
  const lines = logsByJobId.get(jobId) ?? []
  const safeAfter = Math.max(0, Math.min(after, lines.length))
  return {
    lines: lines.slice(safeAfter),
    nextCursor: lines.length,
    total: lines.length,
  }
}
