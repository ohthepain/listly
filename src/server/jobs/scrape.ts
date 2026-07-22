import { prisma } from '../db'
import { appendJobLog } from './job-log'
import { scrapeListing } from '../scraper'
import { persistScrapedListing } from './persist-scrape'

export const SCRAPE_LISTINGS_QUEUE = 'scrape_listings'

export type ScrapeListingsPayload = {
  targetIds?: string[]
  airbnbIds?: string[]
  dryRun?: boolean
  manual?: boolean
}

export async function handleScrapeListingsBatch(
  jobs: Array<{ id: string; data: ScrapeListingsPayload }>,
) {
  for (const job of jobs) {
    const dryRun = job.data.dryRun === true
    appendJobLog(
      job.id,
      `Starting scrape job (${dryRun ? 'dry run' : 'live'})${
        job.data.airbnbIds?.length
          ? ` for ${job.data.airbnbIds.join(', ')}`
          : ''
      }`,
    )

    const targets = await prisma.scrapeTarget.findMany({
      where: {
        enabled: true,
        ...(job.data.targetIds?.length
          ? { id: { in: job.data.targetIds } }
          : {}),
        ...(job.data.airbnbIds?.length
          ? { airbnbId: { in: job.data.airbnbIds } }
          : {}),
      },
    })

    appendJobLog(job.id, `Found ${targets.length} scrape target(s)`)

    const results: Array<{ airbnbId: string; ok: boolean; message?: string }> =
      []

    for (const target of targets) {
      appendJobLog(job.id, `Scraping ${target.airbnbId}…`)
      try {
        const scraped = await scrapeListing(
          target.airbnbId,
          target.url ?? undefined,
          {
            onLog: (message, level) => appendJobLog(job.id, message, level),
          },
        )
        const pricedBlocks = scraped.calendarBlocks.filter(
          (block) => block.available && block.price != null,
        ).length
        if (dryRun) {
          appendJobLog(
            job.id,
            `Dry run OK — ${scraped.title} (${scraped.calendarBlocks.length} calendar blocks, ${pricedBlocks} priced)`,
          )
          results.push({ airbnbId: target.airbnbId, ok: true })
          continue
        }

        await persistScrapedListing({ scraped })

        appendJobLog(
          job.id,
          `Saved ${target.airbnbId} — ${scraped.title} (${scraped.calendarBlocks.length} calendar blocks, ${pricedBlocks} priced)`,
        )
        results.push({ airbnbId: target.airbnbId, ok: true })
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e)
        appendJobLog(job.id, `Failed ${target.airbnbId}: ${message}`, 'error')
        results.push({
          airbnbId: target.airbnbId,
          ok: false,
          message,
        })
      }
    }

    const okCount = results.filter((r) => r.ok).length
    const failCount = results.length - okCount
    appendJobLog(
      job.id,
      `Finished — ${okCount} succeeded, ${failCount} failed`,
      failCount > 0 ? 'error' : 'info',
    )

    return {
      dryRun,
      targetCount: targets.length,
      results,
    }
  }
}
