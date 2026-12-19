import "../loadEnv";
import {
  db,
  iposTable,
  subscriptionsTable,
  ipoReservationsTable,
  ipoGmpHistoryTable,
  ipoSourceSnapshotsTable,
  ipoLeadManagersTable,
  ipoPromotersTable,
  ipoIssueObjectsTable,
  companyLogosTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";
import { MarketDataReconciler } from "../services/marketDataReconciler";
import { SebiIpoProvider } from "../providers/core/SebiIpoProvider";

async function runBackfillProductionIpoData() {
  console.log("========================================================");
  console.log("PRODUCTION ALL-CATEGORY IPO DATA BACKFILL");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  console.log(`Processing ${allIpos.length} total IPO records...\n`);

  let countGmp = 0;
  let countSub = 0;
  let countResv = 0;
  let countAux = 0;

  for (const ipo of allIpos) {
    const calcStatus = computeLiveStatus(ipo.openDate, ipo.closeDate, ipo.listingDate);
    const isUnlisted = calcStatus === "upcoming" || calcStatus === "live" || (calcStatus === "closed" && ipo.status !== "listed");

    // 1. Reconcile Core & Market Data
    const reconciled = await MarketDataReconciler.reconcileMarketData(ipo);

    // Save Raw Audit Snapshot
    await db.insert(ipoSourceSnapshotsTable).values({
      id: `snap-${ipo.id}-${Date.now()}`,
      ipoId: ipo.id,
      dataType: "production_reconciliation",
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

    // 2. GMP (Unlisted)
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

      countGmp++;
    }

    // 3. Subscriptions (Live / Final)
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

      countSub++;
    }

    // 4. Reservations (Prospectus Quota)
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

      countResv++;
    }

    // 5. SEBI Core Facts & Auxiliary Metadata
    const coreFacts = await SebiIpoProvider.fetchCoreFacts(ipo.id, ipo.name, ipo.priceBand, ipo.issueSize);
    if (coreFacts) {
      if (coreFacts.leadManagers && coreFacts.leadManagers.length > 0) {
        for (const lm of coreFacts.leadManagers) {
          await db
            .insert(ipoLeadManagersTable)
            .values({
              id: `${ipo.id}-lm-${lm.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
              ipoId: ipo.id,
              name: lm,
              source: coreFacts.source,
            })
            .onConflictDoNothing();
        }
      }

      if (coreFacts.promoters && coreFacts.promoters.length > 0) {
        for (const p of coreFacts.promoters) {
          await db
            .insert(ipoPromotersTable)
            .values({
              id: `${ipo.id}-prom-${p.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
              ipoId: ipo.id,
              name: p,
              source: coreFacts.source,
            })
            .onConflictDoNothing();
        }
      }

      if (coreFacts.objectsOfIssue && coreFacts.objectsOfIssue.length > 0) {
        for (const obj of coreFacts.objectsOfIssue) {
          await db
            .insert(ipoIssueObjectsTable)
            .values({
              id: `${ipo.id}-obj-${obj.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
              ipoId: ipo.id,
              title: obj,
              source: coreFacts.source,
            })
            .onConflictDoNothing();
        }
      }

      countAux++;
    }
  }

  console.log("Production Backfill Complete:");
  console.log(`  - Active GMP Summary Records Updated: ${countGmp}`);
  console.log(`  - Live/Final Subscriptions Updated: ${countSub}`);
  console.log(`  - Verified Prospectus Reservations Updated: ${countResv}`);
  console.log(`  - Auxiliary (LM, Promoters, Objects) Processed: ${countAux}\n`);

  process.exit(0);
}

runBackfillProductionIpoData().catch((err) => console.error(err));
