import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { count, isNotNull, desc } from "drizzle-orm";

async function checkSubscriptions() {
  console.log("========================================================");
  console.log("PHASE 3 — SUBSCRIPTIONS SYSTEM AUDIT");
  console.log("========================================================\n");

  const [totalRows] = await db.select({ c: count() }).from(subscriptionsTable);
  const [totalWithData] = await db.select({ c: count() }).from(subscriptionsTable).where(isNotNull(subscriptionsTable.total));
  const [totalHistoryRows] = await db.select({ c: count() }).from(ipoSubscriptionHistoryTable);

  console.log(`subscriptions table total rows: ${totalRows.c}`);
  console.log(`subscriptions table rows with total IS NOT NULL: ${totalWithData.c}`);
  console.log(`ipo_subscription_history table total rows: ${totalHistoryRows.c}\n`);

  console.log("Top 10 Recent Subscriptions Rows:");
  const subRows = await db.select().from(subscriptionsTable).orderBy(desc(subscriptionsTable.updatedAt)).limit(10);
  console.table(subRows);

  console.log("\nTop 10 Recent Subscription History Rows:");
  const subHistRows = await db.select().from(ipoSubscriptionHistoryTable).orderBy(desc(ipoSubscriptionHistoryTable.capturedAt)).limit(10);
  console.table(subHistRows);

  process.exit(0);
}

checkSubscriptions().catch(err => console.error(err));
