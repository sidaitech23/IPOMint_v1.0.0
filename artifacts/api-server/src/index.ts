import app from "./app";
import { logger } from "./lib/logger";
import { runAggregator } from "./collectors/ipoAggregator";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, async (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }
  logger.info({ port }, "Server listening");

  // Initial sync on startup
  runAggregator().catch((e) => logger.warn({ err: e }, "Initial aggregator run failed"));

  // Auto-sync every 5 minutes
  setInterval(() => {
    runAggregator().catch((e) => logger.warn({ err: e }, "Scheduled aggregator run failed"));
  }, 5 * 60 * 1000);
});
