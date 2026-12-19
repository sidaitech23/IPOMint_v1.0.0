import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { clearIpoCache } from "../routes/ipos";

async function repairCurrentFromHistory() {
  console.log("========================================================");
  console.log("REPAIRING CURRENT DB SUMMARY TABLES FROM LATEST HISTORY");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);

  let gmpRepaired = 0;
  let subRepaired = 0;

  for (const ipo of allIpos) {
    // 1. Repair GMP Summary if NULL but history exists
    if (ipo.gmp == null) {
      const [latestGmp] = await db
        .select()
        .from(ipoGmpHistoryTable)
        .where(eq(ipoGmpHistoryTable.ipoId, ipo.id))
        .orderBy(desc(ipoGmpHistoryTable.recordedAt))
        .limit(1);

      if (latestGmp && latestGmp.gmp != null) {
        await db
          .update(iposTable)
          .set({
            gmp: latestGmp.gmp,
            gmpPercent: latestGmp.gmpPercent ?? null,
            updatedAt: new Date(),
          })
          .where(eq(iposTable.id, ipo.id));
        gmpRepaired++;
        console.log(`[GMP REPAIRED] ${ipo.name} (${ipo.id}): gmp = ₹${latestGmp.gmp}`);
      }
    }

    // 2. Repair Subscriptions Summary if NULL/missing but history exists
    const [sub] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, ipo.id));
    if (!sub || sub.total == null) {
      const [latestSub] = await db
        .select()
        .from(ipoSubscriptionHistoryTable)
        .where(eq(ipoSubscriptionHistoryTable.ipoId, ipo.id))
        .orderBy(desc(ipoSubscriptionHistoryTable.capturedAt))
        .limit(1);

      if (latestSub && latestSub.total != null) {
        await db
          .insert(subscriptionsTable)
          .values({
            ipoId: ipo.id,
            retail: latestSub.retail,
            qib: latestSub.qib,
            nii: latestSub.nii,
            employee: latestSub.employee ?? null,
            total: latestSub.total,
            source: latestSub.source || "NSE Official Exchange Feed",
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: subscriptionsTable.ipoId,
            set: {
              retail: latestSub.retail,
              qib: latestSub.qib,
              nii: latestSub.nii,
              employee: latestSub.employee ?? null,
              total: latestSub.total,
              source: latestSub.source || "NSE Official Exchange Feed",
              updatedAt: new Date(),
            },
          });
        subRepaired++;
        console.log(`[SUB REPAIRED] ${ipo.name} (${ipo.id}): total = ${latestSub.total}x`);
      }
    }
  }

  clearIpoCache();
  console.log("\n========================================================");
  console.log(`Repair Complete: ${gmpRepaired} GMP summaries & ${subRepaired} Subscription summaries restored!`);
  console.log("========================================================\n");

  process.exit(0);
}

repairCurrentFromHistory().catch(err => console.error(err));
