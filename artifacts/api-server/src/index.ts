import "./loadEnv";
import { logger } from "./lib/logger";
import fs from "fs";
import path from "path";

const isProduction = process.env.NODE_ENV === "production";
const useMock = process.env.USE_MOCK_DATA !== "false";

if (isProduction && useMock) {
  logger.error("CRITICAL CONFIGURATION ERROR: Mock data mode is not explicitly disabled in production. You must set USE_MOCK_DATA=false. Refusing to boot!");
  process.exit(1);
}

const apiBaseUrl = process.env.API_BASE_URL;
if (!apiBaseUrl || apiBaseUrl === "http://" || !apiBaseUrl.startsWith("http")) {
  logger.error(`CRITICAL CONFIGURATION ERROR: API_BASE_URL is missing or malformed ("${apiBaseUrl}"). It must be set to a valid URL.`);
  process.exit(1);
}
import app from "./app";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { runAggregator, refreshSubscriptions } from "./collectors/ipoAggregator";
import { clearIpoCache } from "./routes/ipos";
import { startNewsScheduler } from "./services/newsService";
import { startLogoScheduler } from "./collectors/logoCollector";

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

import { withJobLock } from "./lib/jobLock";

async function syncAndClear(): Promise<void> {
  await withJobLock("ipo_aggregator", async () => {
    logger.info("syncAndClear: background aggregator sync started under PostgreSQL advisory lock");
    await runAggregator();
    clearIpoCache();
    logger.info("IPO cache cleared after aggregator sync — next request reads fresh DB");
  });
}

async function runGmpUpdate(): Promise<void> {
  await withJobLock("gmp_collector", async () => {
    logger.info("runGmpUpdate: starting GMP refresh under PostgreSQL advisory lock");
    const { updateGmpForActiveIpos } = await import("./collectors/gmpCollector");
    await updateGmpForActiveIpos();
    clearIpoCache();
  });
}

async function runSubscriptionRefresh(): Promise<void> {
  await withJobLock("subscription_collector", async () => {
    logger.info("runSubscriptionRefresh: starting subscription refresh under PostgreSQL advisory lock");
    const { refreshAllSubscriptions } = await import("./collectors/subscriptionCollector");
    await refreshAllSubscriptions();
    clearIpoCache();
  });
}

async function verifyDatabaseConnection() {
  logger.info("Database: testing connection...");
  try {
    const start = Date.now();
    await db.execute(sql`SELECT 1`);
    logger.info({ durationMs: Date.now() - start }, "Database connection: OK (SELECT 1 succeeded)");

    // Run programmatic migrations for logo columns
    logger.info("Database: running programmatic migrations for logo and pipeline columns...");
    await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS logo_url TEXT;`);
    await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS logo_source TEXT;`);
    await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS logo_fetched_at TIMESTAMP;`);
    await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS pipeline_status TEXT;`);
    await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS pipeline_reason TEXT;`);
    await db.execute(sql`ALTER TABLE ipos ADD COLUMN IF NOT EXISTS pipeline_last_checked_at TIMESTAMP;`);
    logger.info("Database: programmatic migrations completed successfully!");
  } catch (err: any) {
    logger.error(
      {
        message: err.message,
        code: err.code,
        detail: err.detail,
        hint: err.hint,
        stack: err.stack,
      },
      "CRITICAL: Database connection check failed!"
    );
  }
}

function ensureLocalLogosExist() {
  try {
    const targetDir = path.resolve(__dirname, "../../mobile/assets/logos");
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
      logger.info({ targetDir }, "Created mobile assets/logos directory");
    }

    const logoFiles = [
      "sbi-funds.png",
      "alpine-texworld.png",
      "caliber-mining.png",
      "turtlemint.png",
      "hero-fincorp.png",
      "hdb-financial.png",
      "tata-capital.png",
      "ather.png",
      "nsdl.png",
      "physicswallah.png",
    ];

    const pngBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const buffer = Buffer.from(pngBase64, "base64");

    let createdCount = 0;
    for (const file of logoFiles) {
      const filePath = path.join(targetDir, file);
      if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, buffer);
        createdCount++;
      }
    }
    if (createdCount > 0) {
      logger.info({ count: createdCount }, "Created placeholder local logo asset files in mobile package");
    }
  } catch (err) {
    logger.warn({ err }, "Failed to ensure local logo assets exist (non-fatal)");
  }
}

const host = process.env.HOST || "0.0.0.0";
const server = app.listen(port, host, async (err?: any) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }
  logger.info({ port, host }, "Server listening");

  ensureLocalLogosExist();
  await verifyDatabaseConnection();
  const { ipoAliasService } = await import("./services/ipoAliasService");
  await ipoAliasService.initialize();

  logger.info("Sync scheduler started: initiating initial boot run");
  syncAndClear().catch((e) => logger.warn({ err: e }, "Initial aggregator run failed"));
  startNewsScheduler();
  startLogoScheduler();

  // Initial Market Data Run (GMP & Subscriptions) protected by distributed advisory locks
  runGmpUpdate().catch((e) => logger.warn({ err: e }, "Initial GMP update failed"));
  runSubscriptionRefresh().catch((e) => logger.warn({ err: e }, "Initial subscription refresh failed"));

  logger.info("\n============================\nIPO API ROUTES\n============================\nGET /api/ipos\nGET /api/ipos/debug\nGET /api/ipos/:id\nGET /api/ipos/:id/gmp-history\nGET /api/ipos/:id/subscription-history\nGET /api/ipos/:id/financials\n============================\n");
  logger.info("\n============================\nIPO DATA JOBS\n============================\nStatus Update: ENABLED / 5 min\nGMP Unlisted: ENABLED / 15 min\nSubscription: ENABLED / 10 min\nReservation Backfill: ENABLED / Boot\nLogo Retry: ENABLED / 60 min\n============================\n");

  logger.info("Sync scheduler started: registering background sync tasks");
  setInterval(() => {
    syncAndClear().catch((e) => logger.warn({ err: e }, "Scheduled aggregator run failed"));
  }, 5 * 60 * 1000);

  // Periodically refresh GMP (every 15 min) and Subscriptions (every 10 min) under advisory locks
  setInterval(() => {
    runGmpUpdate().catch((e) => logger.warn({ err: e }, "Scheduled GMP update failed"));
  }, 15 * 60 * 1000);

  setInterval(() => {
    runSubscriptionRefresh().catch((e) => logger.warn({ err: e }, "Scheduled subscription refresh failed"));
  }, 10 * 60 * 1000);
});

server.on("error", (err: any) => {
  if (err.code === "EADDRINUSE") {
    logger.error(
      { port, host, code: "PORT_IN_USE" },
      `Port ${port} is already in use by another process. Run: Stop-Process -Id (Get-NetTCPConnection -LocalPort ${port}).OwningProcess -Force (PowerShell) to terminate the stale process holding port ${port}.`
    );
  } else {
    logger.error({ err }, "Server listen error");
  }
  process.exit(1);
});

// Top-level unhandled rejection & uncaught exception handlers (Phase 27)
process.on("unhandledRejection", (reason: any) => {
  logger.error(
    {
      reason: reason instanceof Error ? reason.message : reason,
      stack: reason instanceof Error ? reason.stack : undefined,
    },
    "Unhandled Promise Rejection"
  );
});

process.on("uncaughtException", (error: Error) => {
  logger.fatal({ err: error.message, stack: error.stack }, "Uncaught Exception caught — initiating graceful shutdown");
  process.exit(1);
});

// Graceful shutdown (Phase 26)
function gracefulShutdown(signal: string) {
  logger.info({ signal }, "Received shutdown signal — closing HTTP server gracefully");
  server.close(() => {
    logger.info("HTTP server closed. Exiting process.");
    process.exit(0);
  });
  setTimeout(() => {
    logger.warn("Graceful shutdown timeout exceeded — forcing process exit");
    process.exit(1);
  }, 10000);
}

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

