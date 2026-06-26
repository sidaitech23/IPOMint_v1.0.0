import app from "./app";
import { logger } from "./lib/logger";
import { runAggregator } from "./collectors/ipoAggregator";
import { clearIpoCache, fetchAllNews } from "./routes/ipos";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function syncAndClear(): Promise<void> {
  await runAggregator();
  clearIpoCache();
  logger.info("IPO cache cleared after aggregator sync — next request reads fresh DB");
}

async function warmNews(): Promise<void> {
  await fetchAllNews(true);
}

app.listen(port, async (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }
  logger.info({ port }, "Server listening");

  syncAndClear().catch((e) => logger.warn({ err: e }, "Initial aggregator run failed"));
  warmNews().catch((e) => logger.warn({ err: e }, "Initial news warm failed"));

  setInterval(() => {
    syncAndClear().catch((e) => logger.warn({ err: e }, "Scheduled aggregator run failed"));
  }, 5 * 60 * 1000);

  setInterval(() => {
    warmNews().catch((e) => logger.warn({ err: e }, "Scheduled news refresh failed"));
  }, 5 * 60 * 1000);
});
