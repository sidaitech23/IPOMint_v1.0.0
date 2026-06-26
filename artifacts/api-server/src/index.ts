import app from "./app";
import { logger } from "./lib/logger";
import { runAggregator, refreshSubscriptions } from "./collectors/ipoAggregator";
import { clearIpoCache, fetchAllNews } from "./routes/ipos";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const SUBSCRIPTION_MARKET_INTERVAL_MS  = 15 * 60 * 1000; // 15 min during market hours
const SUBSCRIPTION_OFFHOURS_INTERVAL_MS = 60 * 60 * 1000; // 60 min outside market hours

/**
 * Returns true if the current wall-clock time falls within Indian market hours
 * (9:00 AM – 6:00 PM IST, i.e. UTC+5:30). Subscription data changes most
 * rapidly during this window, so we poll more aggressively then.
 */
function isMarketHours(): boolean {
  const nowUtcMs = Date.now();
  const istOffsetMs = (5 * 60 + 30) * 60 * 1000; // IST = UTC+5:30
  const istDate = new Date(nowUtcMs + istOffsetMs);
  const istTotalMinutes = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
  return istTotalMinutes >= 9 * 60 && istTotalMinutes < 18 * 60; // 09:00–18:00 IST
}

/**
 * Runs a subscription refresh then schedules the next one.  The interval
 * adapts: 15 min during market hours (9 AM–6 PM IST), 60 min otherwise.
 */
function scheduleSubscriptionRefresh(): void {
  const inMarket = isMarketHours();
  const intervalMs = inMarket ? SUBSCRIPTION_MARKET_INTERVAL_MS : SUBSCRIPTION_OFFHOURS_INTERVAL_MS;
  const intervalLabel = inMarket ? "15 min (market hours)" : "60 min (off-hours)";

  setTimeout(() => {
    logger.info({ intervalLabel }, "Subscription refresh: starting scheduled run");
    refreshSubscriptions()
      .then(() => {
        clearIpoCache();
        logger.info("IPO cache cleared after subscription refresh — next request reads fresh figures");
      })
      .catch((e) => logger.warn({ err: e }, "Scheduled subscription refresh failed"))
      .finally(() => scheduleSubscriptionRefresh());
  }, intervalMs);

  logger.info({ intervalLabel, nextInMs: intervalMs }, "Subscription refresh: next run scheduled");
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
  refreshSubscriptions().catch((e) => logger.warn({ err: e }, "Initial subscription refresh failed"));

  setInterval(() => {
    syncAndClear().catch((e) => logger.warn({ err: e }, "Scheduled aggregator run failed"));
  }, 5 * 60 * 1000);

  setInterval(() => {
    warmNews().catch((e) => logger.warn({ err: e }, "Scheduled news refresh failed"));
  }, 5 * 60 * 1000);

  scheduleSubscriptionRefresh();
});
