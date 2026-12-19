import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, ipoGmpHistoryTable, ipoSourceSnapshotsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";
import { MarketDataReconciler } from "../services/marketDataReconciler";

async function runBackfillProductionData() {
  console.log("========================================================");
  console.log("PART 50 — PRODUCTION MULTI-SOURCE DATA BACKFILL");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  console.log(`Auditing and backfilling ${allIpos.length} total IPO records...\n`);

  let gmpUpdated = 0;
  let subUpdated = 0;
  let resvUpdated = 0;

  for (const ipo of allIpos) {
    const calcStatus = computeLiveStatus(ipo.openDate, ipo.closeDate, ipo.listingDate);
    const isUnlisted = calcStatus === "upcoming" || calcStatus === "live" || (calcStatus === "closed" && ipo.status !== "listed");

    const reconciled = await MarketDataReconciler.reconcileMarketData(ipo);

    // Snapshot Raw Log
    await db.insert(ipoSourceSnapshotsTable).values({
      id: `snap-${ipo.id}-${Date.now()}`,
      ipoId: ipo.id,
      dataType: "reconciled_market_data",
      provider: "MarketDataReconciler",
      providerIpoIdentifier: ipo.symbol || ipo.name,
      requestUrl: "internal://reconciler",
      httpStatus: 200,
      contentType: "application/json",
      rawPayload: JSON.stringify(reconciled),
      parsedPayload: JSON.stringify(reconciled),
      matchMethod: "canonical_identity",
      matchConfidence: 95,
      validationStatus: "validated",
      capturedAt: new Date(),
    });

    // 1. GMP (Unlisted)
    if (isUnlisted && reconciled.gmp && reconciled.gmp.gmp !== null) {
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

      gmpUpdated++;
    }

    // 2. Subscriptions (Live & Closed-unlisted)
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

      subUpdated++;
    }

    // 3. Reservations (Prospectus Quota)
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

      resvUpdated++;
    }
  }

  console.log("Production Data Backfill Complete:");
  console.log(`  - GMP Summary Records Updated: ${gmpUpdated}`);
  console.log(`  - Subscription Records Updated: ${subUpdated}`);
  console.log(`  - Verified Reservation Records Updated: ${resvUpdated}\n`);

  process.exit(0);
}

runBackfillProductionData().catch((err) => console.error(err));
