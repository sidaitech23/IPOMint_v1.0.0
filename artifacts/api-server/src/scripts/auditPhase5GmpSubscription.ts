import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable, subscriptionsTable } from "@workspace/db";
import { sql, desc } from "drizzle-orm";

async function main() {
  console.log("=== PHASE 5: GMP & SUBSCRIPTION DATA INTEGRITY AUDIT ===\n");

  // 1. GMP History Analysis
  const [totalGmpRows] = await db.select({ count: sql<number>`count(*)::int` }).from(ipoGmpHistoryTable);
  const distinctGmpIpos = await db
    .select({ ipoId: ipoGmpHistoryTable.ipoId, count: sql<number>`count(*)::int` })
    .from(ipoGmpHistoryTable)
    .groupBy(ipoGmpHistoryTable.ipoId);

  console.log(`GMP History Table:`);
  console.log(`- Total History Records: ${totalGmpRows.count}`);
  console.log(`- Distinct IPOs with GMP History: ${distinctGmpIpos.length}`);

  // Check top 5 IPOs by GMP history records
  distinctGmpIpos.sort((a, b) => b.count - a.count);
  console.log(`- Top 5 IPOs with most GMP history entries:`, distinctGmpIpos.slice(0, 5));

  // Check sample GMP records for top IPO
  if (distinctGmpIpos.length > 0) {
    const topIpoId = distinctGmpIpos[0].ipoId;
    const records = await db
      .select()
      .from(ipoGmpHistoryTable)
      .where(sql`${ipoGmpHistoryTable.ipoId} = ${topIpoId}`)
      .orderBy(desc(ipoGmpHistoryTable.recordedAt))
      .limit(5);
    console.log(`\nSample historical GMP rows for "${topIpoId}":`);
    console.table(records.map(r => ({
      ipoId: r.ipoId,
      gmp: r.gmp,
      percent: r.gmpPercent,
      source: r.source,
      recordedAt: r.recordedAt?.toISOString()
    })));
  }

  // 2. Subscriptions Analysis
  const [totalSubRows] = await db.select({ count: sql<number>`count(*)::int` }).from(subscriptionsTable);
  const [totalSubHistRows] = await db.select({ count: sql<number>`count(*)::int` }).from(ipoSubscriptionHistoryTable);

  console.log(`\nSubscription Tables:`);
  console.log(`- Total Current Subscriptions rows (subscriptions table): ${totalSubRows.count}`);
  console.log(`- Total Subscription History rows (ipo_subscription_history table): ${totalSubHistRows.count}`);

  const sampleSubs = await db.select().from(subscriptionsTable).limit(10);
  console.log(`\nSample current subscriptions (first 10):`);
  console.table(sampleSubs.map(s => ({
    ipoId: s.ipoId,
    retail: s.retail,
    qib: s.qib,
    nii: s.nii,
    bNii: s.bNii,
    sNii: s.sNii,
    total: s.total,
    isFinal: s.isFinal,
    source: s.source
  })));

  // Check null vs zero distribution
  const subStats = await db.select({
    totalRows: sql<number>`count(*)::int`,
    nullRetail: sql<number>`count(*) filter (where ${subscriptionsTable.retail} is null)::int`,
    zeroRetail: sql<number>`count(*) filter (where ${subscriptionsTable.retail} = 0)::int`,
    positiveRetail: sql<number>`count(*) filter (where ${subscriptionsTable.retail} > 0)::int`,
    nullTotal: sql<number>`count(*) filter (where ${subscriptionsTable.total} is null)::int`,
    zeroTotal: sql<number>`count(*) filter (where ${subscriptionsTable.total} = 0)::int`,
    positiveTotal: sql<number>`count(*) filter (where ${subscriptionsTable.total} > 0)::int`,
  }).from(subscriptionsTable);
  console.log(`\nSubscription Value Distribution (Null vs 0 vs >0):`, subStats[0]);

  process.exit(0);
}

main().catch(e => {
  console.error("Audit error:", e);
  process.exit(1);
});
