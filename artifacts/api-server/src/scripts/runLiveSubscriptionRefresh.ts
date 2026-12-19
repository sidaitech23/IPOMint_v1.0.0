import "../loadEnv";
import { refreshAllSubscriptions } from "../collectors/subscriptionCollector";
import { db, subscriptionsTable } from "@workspace/db";
import { count, isNotNull } from "drizzle-orm";

async function runSubscriptionRefresh() {
  console.log("========================================================");
  console.log("EXECUTING LIVE SUBSCRIPTION REFRESH CYCLE");
  console.log("========================================================\n");

  const countUpdated = await refreshAllSubscriptions();
  console.log(`\nUpdated ${countUpdated} live IPO subscription records.\n`);

  const [totalRows] = await db.select({ c: count() }).from(subscriptionsTable);
  const [totalWithData] = await db.select({ c: count() }).from(subscriptionsTable).where(isNotNull(subscriptionsTable.total));

  console.log(`subscriptions table total rows: ${totalRows.c}`);
  console.log(`subscriptions table rows with total IS NOT NULL: ${totalWithData.c}`);

  process.exit(0);
}

runSubscriptionRefresh().catch(err => console.error(err));
