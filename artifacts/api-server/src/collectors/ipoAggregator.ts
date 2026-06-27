/**
 * ipoAggregator.ts
 *
 * Orchestrates the live IPO data pipeline:
 *   1. Clear any records that were inserted by the old hardcoded seed
 *   2. Purge known-fictional IDs from DB
 *   3. Try all live providers via liveIpoCollector (Finnhub → Groww → Yahoo → NSE → MC)
 *   4. If a provider succeeds:
 *        a. Upsert fresh data into PostgreSQL
 *        b. Prune non-listed entries that are no longer in the live source
 *   5. If all providers fail, DB retains the last successfully-synced records
 *   6. Recompute statuses from real dates for every row
 *   7. Purge any "upcoming" rows whose close date is >90 days past
 *
 * NO hardcoded / seeded IPO data.
 * NO silent fallback to demo records.
 * If DB is empty (first run, no token), GET /api/ipos returns [].
 *
 * To activate live data: set FINNHUB_TOKEN environment variable.
 * Free signup at https://finnhub.io
 */

import { inArray, eq, notInArray } from "drizzle-orm";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { collectLiveIpos, type LiveIpo, getProviderHealth } from "./liveIpoCollector";
import { collectSubscriptions } from "./subscriptionCollector";

export { getProviderHealth };

// ─── Records inserted by the old hardcoded SEED_IPOS (now removed from code).
//     These IDs are deleted from the DB on every sync so the app never serves
//     data that didn't come from a live provider.

const SEEDED_IDS = [
  "swiggy", "hyundai", "waaree", "bajajhfl", "ixigo", "emcure", "awfis",
  "ather-energy", "ntpcgreen", "tata-capital", "zepto", "boat", "sagility",
  // Also any variant spellings that might exist
  "ather-energy-ltd", "tata-capital-ltd", "zepto-kiranakart",
  "boat-imagine-ma", "ntpc-green-ener", "ixigo-le-travenu",
  "emcure-pharmac", "awfis-space-sol", "bajaj-housing", "sagility-india",
  "swiggy-ltd", "hyundai-motor", "waaree-energies",
];

// Known-fictional IDs that must never re-enter the DB from any source.
const FICTIONAL_IDS = [
  "oyo-hotels", "navi-tech", "moksha8-pharma", "physics-wallah",
  "bluestone-co", "pine-labs", "groww", "meesho",
  "rajsree-elec", "orion-infra", "vedic-agro",
];

const ALL_BLOCKED_IDS = [...new Set([...SEEDED_IDS, ...FICTIONAL_IDS])];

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

// ─── Clear legacy seed records ────────────────────────────────────────────────

async function clearSeedData(): Promise<void> {
  try {
    await db.delete(subscriptionsTable).where(inArray(subscriptionsTable.ipoId, ALL_BLOCKED_IDS));
    await db.delete(iposTable).where(inArray(iposTable.id, ALL_BLOCKED_IDS));
    logger.info({ count: ALL_BLOCKED_IDS.length }, "ipoAggregator: seed/fictional IDs cleared from DB");
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: seed clear failed (non-fatal)");
  }
}

// ─── DB upsert ────────────────────────────────────────────────────────────────

async function upsertIpos(records: LiveIpo[], providerName: string): Promise<{ upserted: number; failed: number }> {
  let upserted = 0;
  let failed   = 0;

  for (const r of records) {
    if (ALL_BLOCKED_IDS.includes(r.id)) {
      logger.warn({ id: r.id }, "ipoAggregator: skipped blocked ID from live provider");
      continue;
    }

    const status = computeStatus(r.openDate, r.closeDate, r.listingDate);

    try {
      await db
        .insert(iposTable)
        .values({
          id: r.id, name: r.name, symbol: r.symbol, type: r.type,
          exchange: r.exchange, priceBand: r.priceBand, lotSize: r.lotSize,
          issueSize: r.issueSize, openDate: r.openDate, closeDate: r.closeDate,
          allotmentDate: r.allotmentDate, listingDate: r.listingDate,
          status, source: providerName,
          logoColor: r.logoColor, logoInitial: r.logoInitial,
          industry: r.industry, rating: r.rating,
          gmp: r.gmp, gmpPercent: r.gmpPercent, updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: iposTable.id,
          set: {
            name: r.name, symbol: r.symbol, priceBand: r.priceBand,
            lotSize: r.lotSize, issueSize: r.issueSize, openDate: r.openDate,
            closeDate: r.closeDate, allotmentDate: r.allotmentDate,
            listingDate: r.listingDate, status, source: providerName,
            gmp: r.gmp, gmpPercent: r.gmpPercent, updatedAt: new Date(),
          },
        });

      await db
        .insert(subscriptionsTable)
        .values({ ipoId: r.id, retail: r.retail, qib: r.qib, nii: r.nii, employee: 0, total: r.total, updatedAt: new Date() })
        .onConflictDoNothing();

      upserted++;
    } catch (err) {
      logger.warn({ err, id: r.id }, "ipoAggregator: upsert failed");
      failed++;
    }
  }

  return { upserted, failed };
}

// ─── Prune entries no longer in the live source ───────────────────────────────
//
// After a successful sync, delete upcoming/live/closed entries of each type
// that the live provider no longer returns.
// Listed entries are NEVER pruned (historical facts).
// SME entries are never pruned if the sync only returned Mainboard data (and vice-versa).

async function pruneRemovedEntries(liveIds: Set<string>, typesWithData: Set<string>): Promise<void> {
  if (liveIds.size === 0) return; // never prune on empty provider response
  try {
    const dbRows = await db
      .select({ id: iposTable.id, status: iposTable.status, type: iposTable.type })
      .from(iposTable);

    const staleIds = dbRows
      .filter(r => {
        if (r.status === "listed") return false;             // never prune listed
        if (!typesWithData.has(r.type ?? "Mainboard")) return false; // only prune covered types
        return !liveIds.has(r.id);
      })
      .map(r => r.id);

    if (staleIds.length > 0) {
      await db.delete(subscriptionsTable).where(inArray(subscriptionsTable.ipoId, staleIds));
      await db.delete(iposTable).where(inArray(iposTable.id, staleIds));
      logger.info({ count: staleIds.length, ids: staleIds }, "ipoAggregator: pruned entries no longer in live source");
    } else {
      logger.info("ipoAggregator: no stale entries to prune");
    }
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: prune failed (non-fatal)");
  }
}

// ─── Status refresh ───────────────────────────────────────────────────────────

async function refreshDbStatuses(): Promise<void> {
  try {
    const rows = await db
      .select({ id: iposTable.id, openDate: iposTable.openDate, closeDate: iposTable.closeDate, listingDate: iposTable.listingDate })
      .from(iposTable);
    for (const row of rows) {
      const s = computeStatus(row.openDate ?? "", row.closeDate ?? "", row.listingDate ?? "");
      await db.update(iposTable).set({ status: s, updatedAt: new Date() }).where(eq(iposTable.id, row.id));
    }
    logger.info({ count: rows.length }, "ipoAggregator: DB statuses refreshed from real dates");
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: status refresh failed");
  }
}

// ─── Prune stale upcoming ─────────────────────────────────────────────────────

async function purgeStaleUpcoming(): Promise<void> {
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const rows = await db.select({ id: iposTable.id, closeDate: iposTable.closeDate, status: iposTable.status }).from(iposTable);
    const staleIds: string[] = [];
    for (const row of rows) {
      if (row.status !== "upcoming") continue;
      const close = parseDateStr(row.closeDate ?? "");
      if (close && close < cutoff) staleIds.push(row.id);
    }
    if (staleIds.length > 0) {
      await db.delete(subscriptionsTable).where(inArray(subscriptionsTable.ipoId, staleIds));
      await db.delete(iposTable).where(inArray(iposTable.id, staleIds));
      logger.info({ count: staleIds.length }, "ipoAggregator: stale upcoming entries purged");
    } else {
      logger.info("ipoAggregator: no stale upcoming entries");
    }
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: stale purge failed");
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
  finnhubConfigured: boolean;
  dbCount: number;
  dbCountMainboard: number;
  dbCountSme: number;
}

const syncStatus: SyncStatus = {
  lastRun: null,
  lastProviderUsed: null,
  lastIpoCount: 0,
  allProvidersFailed: false,
  finnhubConfigured: !!process.env["FINNHUB_TOKEN"]?.trim(),
  dbCount: 0,
  dbCountMainboard: 0,
  dbCountSme: 0,
};

export function getSyncStatus(): SyncStatus {
  return { ...syncStatus };
}

// ─── Main aggregator ──────────────────────────────────────────────────────────

export async function runAggregator(): Promise<void> {
  const start = Date.now();
  logger.info({ finnhubConfigured: syncStatus.finnhubConfigured }, "ipoAggregator: === sync started ===");

  // Step 1: Remove hardcoded seed records and fictional IDs
  await clearSeedData();

  // Step 2: Try all live providers
  const { ipos, providerUsed, allFailed, finnhubConfigured } = await collectLiveIpos();

  syncStatus.lastRun            = new Date();
  syncStatus.lastProviderUsed   = providerUsed;
  syncStatus.allProvidersFailed = allFailed;
  syncStatus.finnhubConfigured  = finnhubConfigured;

  if (ipos.length > 0) {
    // Step 3a: Split by type and log
    const mainboardIpos = ipos.filter(i => i.type === "Mainboard");
    const smeIpos = ipos.filter(i => i.type === "SME");
    logger.info({ mainboard: mainboardIpos.length, sme: smeIpos.length, total: ipos.length, provider: providerUsed }, "ipoAggregator: fetched IPOs by type");

    // Step 3b: Upsert all
    const deduped = deduplicateByName(ipos);
    logger.info({ raw: ipos.length, deduped: deduped.length, provider: providerUsed }, "ipoAggregator: upserting live data");
    const { upserted, failed } = await upsertIpos(deduped, providerUsed ?? "unknown");
    syncStatus.lastIpoCount = upserted;
    logger.info({ upserted, failed, provider: providerUsed }, "ipoAggregator: live data upserted");

    // Step 3c: Remove IPOs no longer in the live source (type-aware — never prune types not covered by this sync)
    const liveIds = new Set(deduped.map(r => r.id));
    const typesWithData = new Set(deduped.map(r => r.type));
    await pruneRemovedEntries(liveIds, typesWithData);
  } else {
    syncStatus.lastIpoCount = 0;
    if (allFailed && !finnhubConfigured) {
      logger.error(
        "ipoAggregator: NO LIVE PROVIDER CONFIGURED. " +
        "Set FINNHUB_TOKEN to enable live data (free at https://finnhub.io). " +
        "DB retains last successfully-synced records.",
      );
    } else {
      logger.warn("ipoAggregator: all providers returned 0 — DB retains last known records");
    }
  }

  // Step 4: Recompute statuses from real dates
  await refreshDbStatuses();

  // Step 5: Remove upcoming rows that are >90 days stale
  await purgeStaleUpcoming();

  // Update DB count (with type breakdown)
  try {
    const rows = await db.select({ id: iposTable.id, type: iposTable.type }).from(iposTable);
    syncStatus.dbCount        = rows.length;
    syncStatus.dbCountMainboard = rows.filter(r => r.type !== "SME").length;
    syncStatus.dbCountSme       = rows.filter(r => r.type === "SME").length;
  } catch { /* ignore */ }

  logger.info(
    {
      durationMs: Date.now() - start,
      providerUsed: providerUsed ?? (finnhubConfigured ? "none (all failed)" : "none (FINNHUB_TOKEN not set)"),
      mainboard: syncStatus.dbCountMainboard,
      sme: syncStatus.dbCountSme,
      total: syncStatus.dbCount,
      allFailed,
      finnhubConfigured,
    },
    `ipoAggregator: === Sync complete: ${syncStatus.dbCountMainboard} Mainboard + ${syncStatus.dbCountSme} SME IPOs in DB ===`,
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

    const ids = liveOrClosed.map(r => r.id);
    logger.info({ count: ids.length }, "subscriptionCollector: refreshing subscriptions");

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
      } catch (err) {
        logger.warn({ err, ipoId: result.ipoId }, "subscriptionCollector: upsert failed");
      }
    }
    logger.info({ upserted, total: fetched.length }, "subscriptionCollector: complete");
  } catch (err) {
    logger.warn({ err }, "subscriptionCollector: refresh failed");
  }
}
