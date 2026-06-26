/**
 * ipoAggregator.ts
 *
 * Orchestrates the live IPO data pipeline:
 *   1. Purge confirmed-fictional / stale entries from the DB
 *   2. Try all live providers via liveIpoCollector (Groww → Yahoo → NSE Archives → Moneycontrol)
 *   3. If any provider succeeds, upsert fresh data into PostgreSQL
 *   4. If all providers fail, DB retains the last successfully-synced records
 *   5. Recompute statuses from real dates for every row
 *   6. Purge any "upcoming" rows whose close date is >90 days past
 *
 * NO hardcoded / seeded IPO data.  The only source of truth is:
 *   a) Live provider data (when accessible)
 *   b) Previously synced DB records (when all providers are blocked)
 */

import { inArray } from "drizzle-orm";
import { eq } from "drizzle-orm";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { collectLiveIpos, type LiveIpo, getProviderHealth } from "./liveIpoCollector";
import { collectSubscriptions } from "./subscriptionCollector";

export { getProviderHealth };

// ─── Date helpers ─────────────────────────────────────────────────────────────

const MONTH_MAP: Record<string, number> = {
  jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11,
  january:0,february:1,march:2,april:3,june:5,july:6,august:7,
  september:8,october:9,november:10,december:11,
};

function parseDateStr(s: string): Date | null {
  if (!s || s === "TBA" || s === "—") return null;
  const m1 = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m1) {
    const mon = MONTH_MAP[m1[1].toLowerCase()];
    if (mon !== undefined) return new Date(parseInt(m1[3]), mon, parseInt(m1[2]));
  }
  const m2 = s.match(/^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$/);
  if (m2) {
    const mon = MONTH_MAP[m2[2].toLowerCase()];
    if (mon !== undefined) return new Date(parseInt(m2[3]), mon, parseInt(m2[1]));
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function computeStatus(openDate: string, closeDate: string, listingDate: string): "upcoming" | "live" | "closed" | "listed" {
  const open    = parseDateStr(openDate);
  const close   = parseDateStr(closeDate);
  const listing = parseDateStr(listingDate);
  const now     = new Date();
  const today   = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (listing && today > listing) return "listed";
  if (!open || !close) return "upcoming";
  const closeEnd = new Date(close.getFullYear(), close.getMonth(), close.getDate(), 23, 59, 59);
  if (today < open) return "upcoming";
  if (now <= closeEnd) return "live";
  return "closed";
}

// ─── Confirmed fictional IDs (never allowed back into the DB) ────────────────
//
// These were hardcoded in a previous version of the seed with invented dates.
// Delete them on every sync so they cannot re-appear if an external source
// happens to return a record with a matching name.

const FICTIONAL_IDS = [
  "oyo-hotels",
  "navi-tech",
  "moksha8-pharma",
  "physics-wallah",
  "bluestone-co",
  "pine-labs",
  "groww",
  "meesho",
  "rajsree-elec",
  "orion-infra",
  "vedic-agro",
];

// ─── DB upsert ────────────────────────────────────────────────────────────────

async function upsertIpos(records: LiveIpo[]): Promise<{ upserted: number; failed: number }> {
  let upserted = 0;
  let failed   = 0;

  for (const r of records) {
    // Safety guard: never write a known-fictional ID
    if (FICTIONAL_IDS.includes(r.id)) {
      logger.warn({ id: r.id }, "ipoAggregator: skipped fictional ID from live provider");
      continue;
    }

    const status = computeStatus(r.openDate, r.closeDate, r.listingDate);

    try {
      await db
        .insert(iposTable)
        .values({
          id:           r.id,
          name:         r.name,
          symbol:       r.symbol,
          type:         r.type,
          exchange:     r.exchange,
          priceBand:    r.priceBand,
          lotSize:      r.lotSize,
          issueSize:    r.issueSize,
          openDate:     r.openDate,
          closeDate:    r.closeDate,
          allotmentDate: r.allotmentDate,
          listingDate:  r.listingDate,
          status,
          source:       r.exchange,
          logoColor:    r.logoColor,
          logoInitial:  r.logoInitial,
          industry:     r.industry,
          rating:       r.rating,
          gmp:          r.gmp,
          gmpPercent:   r.gmpPercent,
          updatedAt:    new Date(),
        })
        .onConflictDoUpdate({
          target: iposTable.id,
          set: {
            name:         r.name,
            symbol:       r.symbol,
            priceBand:    r.priceBand,
            lotSize:      r.lotSize,
            issueSize:    r.issueSize,
            openDate:     r.openDate,
            closeDate:    r.closeDate,
            allotmentDate: r.allotmentDate,
            listingDate:  r.listingDate,
            status,
            gmp:          r.gmp,
            gmpPercent:   r.gmpPercent,
            updatedAt:    new Date(),
          },
        });

      // Subscription data
      if (status === "listed") {
        // Listed IPOs: overwrite with verified figures
        await db
          .insert(subscriptionsTable)
          .values({ ipoId: r.id, retail: r.retail, qib: r.qib, nii: r.nii, employee: 0, total: r.total, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: subscriptionsTable.ipoId,
            set:    { retail: r.retail, qib: r.qib, nii: r.nii, total: r.total, updatedAt: new Date() },
          });
      } else {
        // Upcoming/open/closed: insert only if no row exists yet; live subscription
        // updates come from refreshSubscriptions() which has finer-grained logic
        await db
          .insert(subscriptionsTable)
          .values({ ipoId: r.id, retail: r.retail, qib: r.qib, nii: r.nii, employee: 0, total: r.total, updatedAt: new Date() })
          .onConflictDoNothing();
      }

      upserted++;
    } catch (err) {
      logger.warn({ err, id: r.id }, "ipoAggregator: upsert failed");
      failed++;
    }
  }

  return { upserted, failed };
}

// ─── Purge helpers ────────────────────────────────────────────────────────────

async function purgeFictionalEntries(): Promise<void> {
  if (FICTIONAL_IDS.length === 0) return;
  try {
    const delSub = await db
      .delete(subscriptionsTable)
      .where(inArray(subscriptionsTable.ipoId, FICTIONAL_IDS));
    const delIpo = await db
      .delete(iposTable)
      .where(inArray(iposTable.id, FICTIONAL_IDS));
    logger.info({ ids: FICTIONAL_IDS.length }, "ipoAggregator: fictional entries purged");
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: fictional purge failed");
  }
}

async function purgeStaleUpcoming(): Promise<void> {
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const rows = await db
      .select({ id: iposTable.id, closeDate: iposTable.closeDate, status: iposTable.status })
      .from(iposTable);

    const staleIds: string[] = [];
    for (const row of rows) {
      if (row.status !== "upcoming") continue;
      if (!row.closeDate || row.closeDate === "TBA") continue;
      const close = parseDateStr(row.closeDate);
      if (close && close < cutoff) staleIds.push(row.id);
    }

    if (staleIds.length > 0) {
      await db.delete(subscriptionsTable).where(inArray(subscriptionsTable.ipoId, staleIds));
      await db.delete(iposTable).where(inArray(iposTable.id, staleIds));
      logger.info({ count: staleIds.length, ids: staleIds }, "ipoAggregator: stale upcoming entries purged");
    } else {
      logger.info("ipoAggregator: no stale upcoming entries found");
    }
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: stale purge failed");
  }
}

// ─── Status refresh ───────────────────────────────────────────────────────────

async function refreshDbStatuses(): Promise<void> {
  try {
    const ipos = await db
      .select({ id: iposTable.id, openDate: iposTable.openDate, closeDate: iposTable.closeDate, listingDate: iposTable.listingDate })
      .from(iposTable);

    let updated = 0;
    for (const ipo of ipos) {
      const newStatus = computeStatus(ipo.openDate ?? "", ipo.closeDate ?? "", ipo.listingDate ?? "");
      await db.update(iposTable).set({ status: newStatus, updatedAt: new Date() }).where(eq(iposTable.id, ipo.id));
      updated++;
    }
    logger.info({ count: updated }, "ipoAggregator: DB statuses refreshed from real dates");
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: status refresh failed");
  }
}

// ─── Dedup ────────────────────────────────────────────────────────────────────

function deduplicateByName(records: LiveIpo[]): LiveIpo[] {
  const seen = new Map<string, LiveIpo>();
  for (const r of records) {
    const key = r.name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 18);
    if (!seen.has(key)) seen.set(key, r);
  }
  return [...seen.values()];
}

// ─── Sync status export ───────────────────────────────────────────────────────

interface SyncStatus {
  lastRun: Date | null;
  lastProviderUsed: string | null;
  lastIpoCount: number;
  allProvidersFailed: boolean;
  dbCount: number;
}

const syncStatus: SyncStatus = {
  lastRun: null,
  lastProviderUsed: null,
  lastIpoCount: 0,
  allProvidersFailed: false,
  dbCount: 0,
};

export function getSyncStatus(): SyncStatus {
  return { ...syncStatus };
}

// ─── Main aggregator ──────────────────────────────────────────────────────────

export async function runAggregator(): Promise<void> {
  const start = Date.now();
  logger.info("ipoAggregator: === sync started ===");

  // Step 1: Remove known-fictional rows so they never re-appear
  await purgeFictionalEntries();

  // Step 2: Try all live providers
  const { ipos, providerUsed, allFailed } = await collectLiveIpos();

  syncStatus.lastRun = new Date();
  syncStatus.lastProviderUsed = providerUsed;
  syncStatus.allProvidersFailed = allFailed;

  if (ipos.length > 0) {
    const deduped = deduplicateByName(ipos);
    logger.info({ raw: ipos.length, deduped: deduped.length, provider: providerUsed }, "ipoAggregator: upserting live data");
    const { upserted, failed } = await upsertIpos(deduped);
    syncStatus.lastIpoCount = upserted;
    logger.info({ upserted, failed, provider: providerUsed }, "ipoAggregator: live data upserted");
  } else {
    logger.warn(
      "ipoAggregator: all providers returned 0 IPOs — retaining existing DB records (last good sync)",
    );
    syncStatus.lastIpoCount = 0;
  }

  // Step 3: Recompute statuses from real dates for all rows
  await refreshDbStatuses();

  // Step 4: Clean up stale rows
  await purgeStaleUpcoming();

  // Update DB count
  try {
    const rows = await db.select({ id: iposTable.id }).from(iposTable);
    syncStatus.dbCount = rows.length;
  } catch { /* ignore */ }

  logger.info(
    {
      durationMs:   Date.now() - start,
      providerUsed: providerUsed ?? "none (DB fallback)",
      dbCount:      syncStatus.dbCount,
      allFailed,
    },
    "ipoAggregator: === sync complete ===",
  );
}

// ─── Subscription refresh ─────────────────────────────────────────────────────

export async function refreshSubscriptions(): Promise<void> {
  try {
    const liveOrClosed = await db
      .select({ id: iposTable.id, status: iposTable.status })
      .from(iposTable)
      .where(inArray(iposTable.status, ["live", "closed"]));

    if (liveOrClosed.length === 0) {
      logger.info("subscriptionCollector: no live/closed IPOs to refresh");
      return;
    }

    const ids = liveOrClosed.map((r) => r.id);
    logger.info({ count: ids.length }, "subscriptionCollector: attempting subscription refresh");

    const fetched = await collectSubscriptions(ids);

    if (fetched.length === 0) {
      logger.info("subscriptionCollector: all sources blocked — keeping existing DB values");
      return;
    }

    let upserted = 0;
    for (const result of fetched) {
      try {
        await db
          .insert(subscriptionsTable)
          .values({ ipoId: result.ipoId, retail: result.retail, qib: result.qib, nii: result.nii, employee: 0, total: result.total, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: subscriptionsTable.ipoId,
            set: {
              ...(result.retail > 0 ? { retail: result.retail } : {}),
              ...(result.qib    > 0 ? { qib:    result.qib    } : {}),
              ...(result.nii    > 0 ? { nii:    result.nii    } : {}),
              ...(result.total  > 0 ? { total:  result.total  } : {}),
              updatedAt: new Date(),
            },
          });
        upserted++;
        logger.info({ ipoId: result.ipoId, total: result.total }, "subscriptionCollector: subscription upserted");
      } catch (err) {
        logger.warn({ err, ipoId: result.ipoId }, "subscriptionCollector: upsert failed");
      }
    }
    logger.info({ upserted, total: fetched.length }, "subscriptionCollector: subscription refresh complete");
  } catch (err) {
    logger.warn({ err }, "subscriptionCollector: refresh failed — keeping existing DB values");
  }
}
