import "../loadEnv";
import { db } from "@workspace/db";
import { iposTable } from "@workspace/db/schema";
import { updateGmpForActiveIpos } from "../collectors/gmpCollector";
import { refreshAllSubscriptions } from "../collectors/subscriptionCollector";
import { logger } from "../lib/logger";

export async function backfillLiveMarketData(): Promise<{
  gmpUpdated: number;
  subscriptionsUpdated: number;
}> {
  logger.info("[MarketDataBackfill] Starting live market data backfill...");

  const gmpUpdated = await updateGmpForActiveIpos();
  const subscriptionsUpdated = await refreshAllSubscriptions();

  const result = {
    gmpUpdated,
    subscriptionsUpdated,
  };

  logger.info({ result }, "[MarketDataBackfill] Completed live market data backfill execution.");
  return result;
}

if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
  backfillLiveMarketData()
    .then((res) => {
      console.log("Live Market Data Backfill Result:", JSON.stringify(res, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("Live Market Data Backfill Error:", err);
      process.exit(1);
    });
}
