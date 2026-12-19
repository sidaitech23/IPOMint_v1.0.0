import "../loadEnv";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { sql, inArray } from "drizzle-orm";
import { computeLiveStatus, getDetailedIpoStatus } from "../lib/ipoDateUtils";

async function main() {
  console.log("=== BATCH 5 - TASK 2 & 3: SUBSCRIPTION AUDIT ===");

  // 1. Total counts in tables
  const [totalSub] = await db.select({ count: sql<number>`count(*)` }).from(subscriptionsTable);
  const [totalHist] = await db.select({ count: sql<number>`count(*)` }).from(ipoSubscriptionHistoryTable);

  console.log(`Total rows in subscriptionsTable: ${Number(totalSub?.count)}`);
  console.log(`Total rows in ipoSubscriptionHistoryTable: ${Number(totalHist?.count)}`);

  // 2. Identify 6 live IPOs in the window 15-19 Oct 2026
  const allIpos = await db.select().from(iposTable);
  const liveIpos = allIpos.filter((i) => {
    const s = computeLiveStatus(i.openDate, i.closeDate, i.listingDate, i.status);
    return s === "live";
  });

  console.log(`\nFound ${liveIpos.length} LIVE IPOs right now:`);
  for (const ipo of liveIpos) {
    const detailed = getDetailedIpoStatus(ipo.openDate, ipo.closeDate, ipo.allotmentDate, ipo.listingDate, ipo.status);
    console.log(`- ${ipo.id} (${ipo.name}) | Window: ${ipo.openDate} - ${ipo.closeDate} | Status: ${detailed.status} | Session: ${detailed.biddingSession.status} (${detailed.biddingSession.active ? 'ACTIVE' : 'INACTIVE'})`);
  }

  // 3. Check subscriptionsTable rows for these live IPOs
  const liveIds = liveIpos.map((i) => i.id);
  const subRows = await db.select().from(subscriptionsTable).where(inArray(subscriptionsTable.ipoId, liveIds));
  console.log(`\nMatching rows in subscriptionsTable for live IPOs: ${subRows.length}`);
  console.table(subRows.map(r => ({
    ipoId: r.ipoId,
    retail: r.retail,
    qib: r.qib,
    nii: r.nii,
    total: r.total,
    source: r.source,
    updatedAt: r.updatedAt,
  })));

  // 4. Check ipoSubscriptionHistoryTable rows for these live IPOs
  const histRows = await db.select().from(ipoSubscriptionHistoryTable).where(inArray(ipoSubscriptionHistoryTable.ipoId, liveIds));
  console.log(`\nMatching rows in ipoSubscriptionHistoryTable for live IPOs: ${histRows.length}`);
  console.table(histRows.map(r => ({
    id: r.id,
    ipoId: r.ipoId,
    retail: r.retail,
    qib: r.qib,
    nii: r.nii,
    total: r.total,
    dayNumber: r.dayNumber,
    source: r.source,
    capturedAt: r.capturedAt,
  })));

  // 5. Check all history rows breakdown by source across entire DB
  const historyBySource = await db.execute(sql`
    SELECT source, count(*) as count, count(DISTINCT ipo_id) as distinct_ipos
    FROM ipo_subscription_history
    GROUP BY source
  `);
  console.log("\nSubscription History by Source in entire DB:");
  console.table(historyBySource.rows || historyBySource);
}

main().catch(console.error);
