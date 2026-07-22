/**
 * Long-running pg-boss workers (use in production or alongside dev API).
 */
import "dotenv/config";
import { getBoss } from "./server/jobs/boss";
import { scheduleDailyScrape } from "./server/jobs/queue";

const main = async () => {
  await getBoss();
  await scheduleDailyScrape();
  console.log("[scrape job] pg-boss worker started (daily scrape at 06:00 UTC)");
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
