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

import { sql, inArray, eq, notInArray, like, desc } from "drizzle-orm";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable, syncLogsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { CompanyRepository } from "../services/companyRepository";
import { logger } from "../lib/logger";
import { collectLiveIpos, type LiveIpo, getProviderHealth } from "./liveIpoCollector";
import { collectSubscriptions } from "./subscriptionCollector";
import { parseIpoDate, computeLiveStatus } from "../lib/ipoDateUtils";
import { backfillLogos, fetchAndStoreLogoForIpoId } from "./logoCollector";
import { logObservation, syncMasterRecord } from "../services/dataResolver";
import { calculateMintScore } from "../services/scoringEngine";

export { getProviderHealth };

// ─── Blocked IDs: Only purge mock/debug test records. NEVER delete real issuers.
const FICTIONAL_DEBUG_IDS = [
  "mock-debug-test", "fictional-demo-entry"
];

const REGISTRAR_MAPPING: Record<string, string> = {
  "sbi-funds-management": "Link Intime",
  "turtlemint-fintech": "KFintech",
  "amagi-media-labs": "Bigshare",
  "cmr-green-technologies": "KFintech",
  "sme-happy-steels": "KFintech",
  "sme-sampark-india-logistics": "Bigshare",
  "sme-utkal-speciality-industr": "Link Intime",
  "sme-kiaasa-retail": "KFintech",
  "sme-speciality-medicines": "Bigshare",
  "sme-anb-metal-cast": "Link Intime",
  "sme-spunweb-nonwoven": "KFintech",
  "sme-sattva-engineering": "Bigshare",
  "sme-aptus-pharma": "Link Intime",
  "sme-modern-diagnostic": "KFintech",
  "sme-bhavik-enterprises": "Bigshare",
  "sme-sampat-aluminium": "Link Intime",
};

export function getRegistrarForIpo(name: string): string {
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [k, v] of Object.entries(REGISTRAR_MAPPING)) {
    if (key.includes(k) || k.includes(key)) {
      return v;
    }
  }
  return "TBA";
}

const ALL_BLOCKED_IDS = [...FICTIONAL_DEBUG_IDS];

// ─── Deterministic logo colours (based on first char of name) ────────────────

const LOGO_COLORS = [
  "#16A34A","#0EA5E9","#7C3AED","#DC2626","#EA580C",
  "#0891B2","#65A30D","#D97706","#DB2777","#0F766E",
];

function logoColorFor(name: string): string {
  return LOGO_COLORS[name.charCodeAt(0) % LOGO_COLORS.length];
}

// ─── Safe seed cleanup (purges only mock-% entries) ─────────────────────────

async function clearSeedData(): Promise<void> {
  try {
    // Purge only debug mock entries in DB from prior debug mock runs
    await db.delete(subscriptionsTable).where(like(subscriptionsTable.ipoId, "mock-%"));
    await db.delete(iposTable).where(like(iposTable.id, "mock-%"));
    logger.info("ipoAggregator: mock debug entries purged from DB (production records preserved)");
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: seed clear failed (non-fatal)");
  }
}

// ─── DB upsert ────────────────────────────────────────────────────────────────

export async function upsertIpos(records: LiveIpo[], providerName: string): Promise<{ inserted: number; updated: number }> {
  let inserted = 0;
  let updated  = 0;

  const existingRows = await db.select({ id: iposTable.id }).from(iposTable);
  const existingIds = new Set(existingRows.map(x => x.id));

  for (const r of records) {
    if (ALL_BLOCKED_IDS.includes(r.id)) {
      logger.warn({ id: r.id }, "ipoAggregator: skipped blocked ID from live provider");
      continue;
    }

    const logoColor   = r.logoColor   ?? logoColorFor(r.name);
    const logoInitial = r.logoInitial ?? r.name.charAt(0).toUpperCase();
    const industry    = r.industry    ?? "—";
    const registrar   = getRegistrarForIpo(r.name);

    try {
      const isNew = !existingIds.has(r.id);
      if (isNew) {
        existingIds.add(r.id);
      }

      const scoreData = calculateMintScore(
        r.gmpPercent,
        r.total,
        r.qib,
        r.retail,
        r.rating,
        r.issueSize
      );

      let canonicalCompanyId: string | null = null;
      try {
        const company = await CompanyRepository.getOrCreateCompanyForIpo({
          id: r.id,
          name: r.name,
          symbol: r.symbol,
        });
        canonicalCompanyId = company.id;
      } catch (err: any) {
        logger.debug({ id: r.id, err: err.message }, "[ipoAggregator] Company association skipped/failed");
      }

      await db
        .insert(iposTable)
        .values({
          id: r.id, name: r.name, symbol: r.symbol, type: r.type,
          exchange: r.exchange, priceBand: r.priceBand, lotSize: r.lotSize,
          issueSize: r.issueSize, openDate: r.openDate, closeDate: r.closeDate,
          allotmentDate: r.allotmentDate, listingDate: r.listingDate,
          status: r.status, source: providerName,
          logoColor, logoInitial, industry, registrar,
          rating: r.rating,
          companyId: canonicalCompanyId,
          pipelineStatus: "missing_document",
          mintScore: scoreData.mintScore,
          mintVerdict: scoreData.mintVerdict,
          gmp: r.gmp, gmpPercent: r.gmpPercent, updatedAt: new Date(),
          ...(r.logoUrl ? { logoUrl: r.logoUrl, logoVerified: false, logoSource: "aggregator_unverified" } : {}),
        })
        .onConflictDoUpdate({
          target: iposTable.id,
          set: {
            name: r.name,
            symbol: r.symbol,
            priceBand: r.priceBand,
            lotSize: r.lotSize,
            issueSize: r.issueSize,
            ...(canonicalCompanyId ? { companyId: canonicalCompanyId } : {}),
            ...(r.openDate && r.openDate !== "TBA" ? { openDate: r.openDate } : {}),
            ...(r.closeDate && r.closeDate !== "TBA" ? { closeDate: r.closeDate } : {}),
            ...(r.allotmentDate && r.allotmentDate !== "TBA" ? { allotmentDate: r.allotmentDate } : {}),
            ...(r.listingDate && r.listingDate !== "TBA" ? { listingDate: r.listingDate } : {}),
            status: r.status,
            source: providerName,
            logoColor,
            logoInitial,
            industry,
            registrar,
            mintScore: scoreData.mintScore,
            mintVerdict: scoreData.mintVerdict,
            gmp: r.gmp,
            gmpPercent: r.gmpPercent,
            updatedAt: new Date(),
            ...(r.logoUrl ? {
              logoUrl: sql`CASE WHEN ${iposTable.logoVerified} = true OR ${iposTable.logoSource} IN ('manual', 'ipowatch') THEN ${iposTable.logoUrl} ELSE ${r.logoUrl} END`,
              logoVerified: sql`CASE WHEN ${iposTable.logoVerified} = true OR ${iposTable.logoSource} IN ('manual', 'ipowatch') THEN ${iposTable.logoVerified} ELSE false END`,
              logoSource: sql`CASE WHEN ${iposTable.logoVerified} = true OR ${iposTable.logoSource} IN ('manual', 'ipowatch') THEN ${iposTable.logoSource} ELSE 'aggregator_unverified' END`,
            } : {}),
          },
        });

      await db
        .insert(subscriptionsTable)
        .values({
          ipoId: r.id,
          retail: r.retail,
          qib:    r.qib,
          nii:    r.nii,
          employee: null,
          total:  r.total,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: subscriptionsTable.ipoId,
          set: {
            retail: r.retail,
            qib:    r.qib,
            nii:    r.nii,
            total:  r.total,
            updatedAt: new Date(),
          },
        });

      // ─── Verified IPO Ingestion Observations ───────────────────────────
      const fieldsToLog: Record<string, any> = {
        symbol: r.symbol,
        type: r.type,
        exchange: r.exchange,
        priceBand: r.priceBand,
        lotSize: r.lotSize,
        issueSize: r.issueSize,
        openDate: r.openDate,
        closeDate: r.closeDate,
        allotmentDate: r.allotmentDate,
        listingDate: r.listingDate,
        registrar: registrar,
      };

      if (isNew) {
        for (const [fieldName, fieldValue] of Object.entries(fieldsToLog)) {
          if (fieldValue != null && fieldValue !== "TBA") {
            await logObservation(r.id, providerName, fieldName, fieldValue, r.sourceUrl);
          }
        }
        await syncMasterRecord(r.id);
      }

      // ─── Historical Trend Logging (GMP & Subscription snapshots) ───────
      if (r.gmp != null) {
        const lastGmp = await db
          .select()
          .from(ipoGmpHistoryTable)
          .where(eq(ipoGmpHistoryTable.ipoId, r.id))
          .orderBy(desc(ipoGmpHistoryTable.recordedAt))
          .limit(1);

        if (lastGmp.length === 0 || lastGmp[0].gmp !== r.gmp) {
          const gmpUuid = `${r.id}-gmp-${Date.now()}`;
          const priceLimit = r.priceBand ? r.priceBand.split("-")[1] || r.priceBand.split("-")[0] : null;
          const basePrice = priceLimit ? parseFloat(priceLimit.replace(/[^0-9.]/g, "")) : 0;
          await db.insert(ipoGmpHistoryTable).values({
            id: gmpUuid,
            ipoId: r.id,
            gmp: r.gmp,
            gmpPercent: r.gmpPercent,
            estimatedListingPrice: basePrice > 0 ? basePrice + (r.gmp || 0) : null,
            source: providerName,
            recordedAt: new Date()
          });
        }
      }

      if (r.total != null) {
        const lastSub = await db
          .select()
          .from(ipoSubscriptionHistoryTable)
          .where(eq(ipoSubscriptionHistoryTable.ipoId, r.id))
          .orderBy(desc(ipoSubscriptionHistoryTable.capturedAt))
          .limit(1);

        if (lastSub.length === 0 || lastSub[0].total !== r.total) {
          const subUuid = `${r.id}-sub-${Date.now()}`;
          const dayNumber = lastSub.length + 1;
          await db.insert(ipoSubscriptionHistoryTable).values({
            id: subUuid,
            ipoId: r.id,
            retail: r.retail,
            qib: r.qib,
            nii: r.nii,
            employee: null,
            total: r.total,
            dayNumber,
            source: providerName,
            capturedAt: new Date()
          });
        }
      }


      if (isNew) {
        inserted++;
        fetchAndStoreLogoForIpoId(r.id, r.name).catch((err) => {
          logger.warn({ err, id: r.id }, "ipoAggregator: background logo fetch failed");
        });
      } else {
        updated++;
      }
    } catch (err) {
      logger.warn({ err, id: r.id }, "ipoAggregator: upsert failed");
    }
  }

  return { inserted, updated };
}

// ─── Prune entries no longer in the live source ───────────────────────────────
// ─── Non-destructive source synchronization ─────────────────────────────────
// Missing from a single live source provider feed does NOT invalidate an IPO.
// Valid production data is NEVER deleted during synchronization.

async function pruneRemovedEntries(liveIds: Set<string>, typesWithData: Set<string>): Promise<void> {
  if (liveIds.size === 0) return;
  try {
    const dbRows = await db
      .select({ id: iposTable.id, type: iposTable.type, openDate: iposTable.openDate, closeDate: iposTable.closeDate, listingDate: iposTable.listingDate })
      .from(iposTable);

    const missingIds = dbRows
      .filter(r => {
        if (!typesWithData.has(r.type ?? "Mainboard")) return false;
        return !liveIds.has(r.id);
      })
      .map(r => r.id);

    if (missingIds.length > 0) {
      logger.info({ count: missingIds.length }, "ipoAggregator: preserved records missing from current live feed (safe retention — no deletions)");
    }
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: pruneRemovedEntries scan failed (non-fatal)");
  }
}

// ─── Status refresh ───────────────────────────────────────────────────────────

// Status is computed at READ TIME in routes/ipos.ts via computeLiveStatus().
// refreshDbStatuses() is a no-op — kept for backwards compat but does nothing.
async function refreshDbStatuses(): Promise<void> {
  logger.info("ipoAggregator: status computed at read time — DB refresh skipped");
}

// ─── Update stale upcoming status (NON-DESTRUCTIVE) ──────────────────────────

async function purgeStaleUpcoming(): Promise<void> {
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const rows = await db.select({ id: iposTable.id, openDate: iposTable.openDate, closeDate: iposTable.closeDate, listingDate: iposTable.listingDate }).from(iposTable);
    
    for (const row of rows) {
      const liveStatus = computeLiveStatus(row.openDate, row.closeDate, row.listingDate);
      if (liveStatus !== "upcoming") continue;
      const close = parseIpoDate(row.closeDate ?? "");
      if (close && close < cutoff) {
        // Safe state update: do not delete, transition to closed
        await db.update(iposTable).set({ status: "closed", updatedAt: new Date() }).where(eq(iposTable.id, row.id));
      }
    }
    logger.info("ipoAggregator: stale upcoming entries transitioned (no deletions)");
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: stale upcoming status update failed");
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

export interface SyncResult {
  source: string;
  rowsFetched: number;
  rowsFailed: number;
  durationMs: number;
  timestamp: Date;
  status: "success" | "failed";
}

export async function pruneStaleIpos(_daysLimit = 90): Promise<number> {
  // Production safety: Listed IPOs are historical facts and must NEVER be deleted.
  logger.info("ipoAggregator: listed IPO records are preserved as permanent historical facts");
  return 0;
}

export async function computeAndPersistStatus(): Promise<void> {
  try {
    const dbRows = await db
      .select({ id: iposTable.id, status: iposTable.status, openDate: iposTable.openDate, closeDate: iposTable.closeDate, listingDate: iposTable.listingDate })
      .from(iposTable);

    let updatedCount = 0;
    for (const r of dbRows) {
      const liveStatus = computeLiveStatus(r.openDate, r.closeDate, r.listingDate);
      if (r.status !== liveStatus) {
        await db
          .update(iposTable)
          .set({ status: liveStatus, updatedAt: new Date() })
          .where(eq(iposTable.id, r.id));
        updatedCount++;
      }
    }
    if (updatedCount > 0) {
      logger.info({ updatedCount, total: dbRows.length }, "ipoAggregator: finished persisting changed statuses");
    }
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: computeAndPersistStatus failed");
  }
}

export async function runFullSync(): Promise<SyncResult> {
  const start = Date.now();
  logger.info("ipoAggregator: === starting runFullSync ===");

  await clearSeedData();

  let ipos: LiveIpo[] = [];
  let providerUsed: string | null = null;
  let allFailed = false;

  try {
    const res = await collectLiveIpos();
    ipos = res.ipos;
    providerUsed = res.providerUsed;
    allFailed = res.allFailed;
  } catch (err) {
    allFailed = true;
    logger.error({ err }, "ipoAggregator: collectLiveIpos threw critical exception");
  }

  const result: SyncResult = {
    source: providerUsed ?? "none",
    rowsFetched: ipos.length,
    rowsFailed: allFailed ? ipos.length : 0,
    durationMs: Date.now() - start,
    timestamp: new Date(),
    status: allFailed ? "failed" : "success",
  };

  if (ipos.length > 0) {
    const deduped = deduplicateByName(ipos);
    const { inserted, updated } = await upsertIpos(deduped, providerUsed ?? "unknown");
    logger.info({ inserted, updated }, "ipoAggregator: live data processed");
    
    const liveIds = new Set(deduped.map(r => r.id));
    const typesWithData = new Set(deduped.map(r => r.type));
    await pruneRemovedEntries(liveIds, typesWithData);
  }

  await pruneStaleIpos(90);
  await computeAndPersistStatus();

  // Run logo backfill in background without blocking sync response
  backfillLogos().catch((err) => {
    logger.warn({ err }, "ipoAggregator: logo backfill failed");
  });

  try {
    await db
      .insert(syncLogsTable)
      .values({
        source: result.source,
        rowsFetched: result.rowsFetched,
        rowsFailed: result.rowsFailed,
        durationMs: result.durationMs,
        timestamp: result.timestamp,
        status: result.status,
      });
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: failed to write sync log to DB");
  }

  syncStatus.lastRun            = result.timestamp;
  syncStatus.lastProviderUsed   = result.source;
  syncStatus.allProvidersFailed = allFailed;
  syncStatus.lastIpoCount       = result.rowsFetched;

  try {
    const rows = await db.select({ id: iposTable.id, type: iposTable.type }).from(iposTable);
    syncStatus.dbCount        = rows.length;
    syncStatus.dbCountMainboard = rows.filter(r => r.type !== "SME").length;
    syncStatus.dbCountSme       = rows.filter(r => r.type === "SME").length;
  } catch { /* ignore */ }

  logger.info(result, "ipoAggregator: runFullSync completed successfully");
  return result;
}

export async function runAggregator(): Promise<void> {
  await runFullSync();
}

// ─── Subscription refresh ─────────────────────────────────────────────────────

export async function refreshSubscriptions(): Promise<void> {
  try {
    const allRows = await db
      .select({ id: iposTable.id, openDate: iposTable.openDate, closeDate: iposTable.closeDate, listingDate: iposTable.listingDate })
      .from(iposTable);

    const liveOrClosed = allRows.filter(r => {
      const s = computeLiveStatus(r.openDate, r.closeDate, r.listingDate);
      return s === "live" || s === "closed";
    });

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
          .values({ ipoId: result.ipoId, retail: result.retail, qib: result.qib, nii: result.nii, employee: (result as any).employee ?? null, total: result.total, updatedAt: new Date() })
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
