import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";
import { MarketDataReconciler } from "../services/marketDataReconciler";

async function runBackfillCurrentIpos() {
  console.log("========================================================");
  console.log("PART 11 — BACKFILL CURRENT IPOS MARKET DATA");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  const targetIpos = allIpos.filter((i) => {
    const calcStatus = computeLiveStatus(i.openDate, i.closeDate, i.listingDate);
    return calcStatus === "upcoming" || calcStatus === "live" || i.status === "upcoming" || i.status === "live";
  });

  console.log(`Found ${targetIpos.length} target IPOs for multi-source market data backfill.\n`);

  let updatedGmpCount = 0;
  let updatedSubCount = 0;
  let updatedResvCount = 0;

  for (const ipo of targetIpos) {
    const reconciled = await MarketDataReconciler.reconcileMarketData(ipo);

    // 1. Update GMP
    if (reconciled.gmp && reconciled.gmp.gmp !== null) {
      await db
        .update(iposTable)
        .set({
          gmp: reconciled.gmp.gmp,
          gmpPercent: reconciled.gmp.gmpPercent ?? null,
          updatedAt: new Date(),
        })
        .where(eq(iposTable.id, ipo.id));

      await db.insert(ipoGmpHistoryTable).values({
        id: `${ipo.id}-gmp-${Date.now()}`,
        ipoId: ipo.id,
        gmp: reconciled.gmp.gmp,
        gmpPercent: reconciled.gmp.gmpPercent ?? null,
        source: reconciled.gmp.source,
        recordedAt: new Date(),
      });

      updatedGmpCount++;
    }

    // 2. Update Subscriptions
    if (reconciled.subscription && reconciled.subscription.total !== null) {
      await db
        .insert(subscriptionsTable)
        .values({
          ipoId: ipo.id,
          retail: reconciled.subscription.retail,
          qib: reconciled.subscription.qib,
          nii: reconciled.subscription.nii,
          employee: reconciled.subscription.employee ?? null,
          total: reconciled.subscription.total,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: subscriptionsTable.ipoId,
          set: {
            retail: reconciled.subscription.retail,
            qib: reconciled.subscription.qib,
            nii: reconciled.subscription.nii,
            employee: reconciled.subscription.employee ?? null,
            total: reconciled.subscription.total,
            updatedAt: new Date(),
          },
        });

      updatedSubCount++;
    }

    // 3. Update Reservations
    if (reconciled.reservation && reconciled.reservation.retailPercent !== null) {
      await db
        .insert(ipoReservationsTable)
        .values({
          id: `${ipo.id}-retail`,
          ipoId: ipo.id,
          category: "retail",
          reservationPercent: reconciled.reservation.retailPercent,
          source: reconciled.reservation.source,
          verified: reconciled.reservation.verified,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [ipoReservationsTable.ipoId, ipoReservationsTable.category],
          set: {
            reservationPercent: reconciled.reservation.retailPercent,
            source: reconciled.reservation.source,
            verified: reconciled.reservation.verified,
            updatedAt: new Date(),
          },
        });

      updatedResvCount++;
    }
  }

  console.log(`Backfill Complete:`);
  console.log(`  - GMP Records Updated: ${updatedGmpCount}`);
  console.log(`  - Subscription Records Updated: ${updatedSubCount}`);
  console.log(`  - Reservation Records Updated: ${updatedResvCount}\n`);

  process.exit(0);
}

runBackfillCurrentIpos().catch((err) => console.error(err));
