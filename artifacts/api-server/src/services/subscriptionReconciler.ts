import { db, subscriptionsTable, ipoSubscriptionCategoriesTable, ipoSubscriptionHistoryTable, ipoSourceSnapshotsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { NseClient } from "./NseClient";
import { BseClient } from "./BseClient";
import { SecondarySubscriptionProvider } from "../providers/subscription/SecondarySubscriptionProvider";
import { logger } from "../lib/logger";

export interface ReconciledSubscription {
  ipoId: string;
  retail: number | null;
  qib: number | null;
  nii: number | null;
  bNii: number | null;
  sNii: number | null;
  employee: number | null;
  total: number | null;
  source: string;
  isFinal: boolean;
  capturedAt: Date;
  categories: {
    category: string;
    offeredShares?: number | null;
    appliedShares?: number | null;
    subscriptionMultiple?: number | null;
  }[];
}

export class SubscriptionReconciler {
  static async reconcileAndSave(ipo: { id: string; symbol?: string | null; name: string; status: string }): Promise<ReconciledSubscription | null> {
    const symbol = ipo.symbol || ipo.id.toUpperCase();
    let result: ReconciledSubscription | null = null;
    let selectedProvider = "";

    // 1. Try Primary NSE Client
    const nseData = await NseClient.fetchIpoSubscription(symbol);
    if (nseData && nseData.total != null) {
      selectedProvider = "NSE Official Exchange Feed";
      result = {
        ipoId: ipo.id,
        retail: nseData.retail,
        qib: nseData.qib,
        nii: nseData.nii,
        bNii: nseData.bNii ?? null,
        sNii: nseData.sNii ?? null,
        employee: nseData.employee ?? null,
        total: nseData.total,
        source: selectedProvider,
        isFinal: ipo.status === "closed" || ipo.status === "listed",
        capturedAt: nseData.capturedAt,
        categories: nseData.categories,
      };
    }

    // 2. Try Secondary BSE Client
    if (!result) {
      const bseData = await BseClient.fetchIpoSubscription(symbol);
      if (bseData && bseData.total != null) {
        selectedProvider = "BSE Official Exchange Feed";
        result = {
          ipoId: ipo.id,
          retail: bseData.retail,
          qib: bseData.qib,
          nii: bseData.nii,
          bNii: bseData.bNii ?? null,
          sNii: bseData.sNii ?? null,
          employee: bseData.employee ?? null,
          total: bseData.total,
          source: selectedProvider,
          isFinal: ipo.status === "closed" || ipo.status === "listed",
          capturedAt: bseData.capturedAt,
          categories: bseData.categories,
        };
      }
    }

    // 3. Fallback to Secondary Subscription Provider (e.g. IPOWatch)
    if (!result) {
      const secData = await SecondarySubscriptionProvider.fetchSubscription(ipo.symbol || "", ipo.name);
      if (secData && secData.total != null) {
        selectedProvider = secData.source;
        result = {
          ipoId: ipo.id,
          retail: secData.retail,
          qib: secData.qib,
          nii: secData.nii,
          bNii: secData.bNii ?? null,
          sNii: secData.sNii ?? null,
          employee: secData.employee ?? null,
          total: secData.total,
          source: selectedProvider,
          isFinal: ipo.status === "closed" || ipo.status === "listed",
          capturedAt: secData.capturedAt,
          categories: [],
        };
      }
    }

    // 4. Persistence to Database & Last-Known-Good Preservation
    if (result) {
      // Save Audit Snapshot
      await db.insert(ipoSourceSnapshotsTable).values({
        id: `sub-snap-${ipo.id}-${Date.now()}`,
        ipoId: ipo.id,
        dataType: "subscription",
        provider: selectedProvider,
        providerIpoIdentifier: symbol,
        requestUrl: `subscription://${selectedProvider}`,
        httpStatus: 200,
        contentType: "application/json",
        rawPayload: JSON.stringify(result),
        parsedPayload: JSON.stringify(result),
        matchMethod: "symbol_and_canonical_name",
        matchConfidence: 95,
        validationStatus: "validated",
        capturedAt: new Date(),
      });

      // Upsert Current Subscriptions Table
      await db
        .insert(subscriptionsTable)
        .values({
          ipoId: ipo.id,
          retail: result.retail,
          qib: result.qib,
          nii: result.nii,
          bNii: result.bNii,
          sNii: result.sNii,
          employee: result.employee,
          total: result.total,
          source: result.source,
          isFinal: result.isFinal,
          lastSuccessfulAt: result.capturedAt,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: subscriptionsTable.ipoId,
          set: {
            retail: result.retail,
            qib: result.qib,
            nii: result.nii,
            bNii: result.bNii,
            sNii: result.sNii,
            employee: result.employee,
            total: result.total,
            source: result.source,
            isFinal: result.isFinal,
            lastSuccessfulAt: result.capturedAt,
            updatedAt: new Date(),
          },
        });

      // Save Detailed Category Shares
      if (result.categories && result.categories.length > 0) {
        for (const cat of result.categories) {
          await db.insert(ipoSubscriptionCategoriesTable).values({
            id: `sub-cat-${ipo.id}-${cat.category}-${Date.now()}`,
            ipoId: ipo.id,
            category: cat.category,
            offeredShares: cat.offeredShares ?? null,
            appliedShares: cat.appliedShares ?? null,
            subscriptionMultiple: cat.subscriptionMultiple ?? null,
            source: selectedProvider,
            capturedAt: new Date(),
          });
        }
      }

      // Insert Time-Series History Snapshot
      await db.insert(ipoSubscriptionHistoryTable).values({
        id: `${ipo.id}-sub-${Date.now()}`,
        ipoId: ipo.id,
        retail: result.retail,
        qib: result.qib,
        nii: result.nii,
        employee: result.employee,
        total: result.total,
        dayNumber: 1,
        source: result.source,
        capturedAt: new Date(),
      });

      logger.info({ ipoId: ipo.id, source: selectedProvider, total: result.total }, "SubscriptionReconciler: Reconciled and saved subscription successfully");
    } else {
      logger.warn({ ipoId: ipo.id }, "SubscriptionReconciler: No subscription provider returned valid data. Preserving last-known-good DB state.");
    }

    return result;
  }
}
