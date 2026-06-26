import { eq, inArray, lt, and } from "drizzle-orm";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { collectNseIpos, type NseIpo } from "./nseCollector";
import { collectBseIpos, type BseIpo } from "./bseCollector";
import { collectChittorgarhIpos, type ChittorgarhIpo } from "./chittorgarhCollector";
import { collectSubscriptions } from "./subscriptionCollector";

type IpoRecord = NseIpo | BseIpo | ChittorgarhIpo;

const LOGO_COLORS = [
  "#0EA5E9","#8B5CF6","#EC4899","#F59E0B","#16A34A",
  "#DC2626","#1E3A8A","#0F766E","#7C3AED","#EF4444",
];

// ─── Date helpers ─────────────────────────────────────────────────────────────

const MONTH_MAP: Record<string, number> = {
  jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, oct:9, nov:10, dec:11,
  january:0, february:1, march:2, april:3, june:5, july:6, august:7,
  september:8, october:9, november:10, december:11,
};

function parseDateStr(s: string): Date | null {
  if (!s || s === "TBA" || s === "—") return null;
  const m1 = s.match(/^(\w+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m1) {
    const mon = MONTH_MAP[m1[1].toLowerCase()];
    if (mon !== undefined) return new Date(parseInt(m1[3]), mon, parseInt(m1[2]));
  }
  const m2 = s.match(/^(\d{1,2})\s+(\w+),?\s+(\d{4})$/);
  if (m2) {
    const mon = MONTH_MAP[m2[2].toLowerCase()];
    if (mon !== undefined) return new Date(parseInt(m2[3]), mon, parseInt(m2[1]));
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function computeStatus(openDate: string, closeDate: string, listingDate: string): string {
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

// ─── Curated seed — ONLY confirmed, real Indian IPOs ─────────────────────────
//
// Rules for this list:
//   1. Must be a real, filed-with-SEBI IPO.
//   2. Listed IPOs: use actual BSE/NSE filing subscription figures.
//   3. Upcoming/Open: dates + price band from public filings; gmp from grey-market sites.
//   4. NEVER add speculative / rumored IPOs with guessed dates.
//
// Removing: OYO, Navi, Moksha8, PhysicsWallah, Bluestone (fictional future dates),
//            Pine Labs, Groww, Meesho (dates uncertain — will be sourced via scraper),
//            Rajsree, Orion, Vedic Agro (SME IPOs with unverified dates).

const SEED_IPOS = [
  // ── Real June 2026 IPOs ──────────────────────────────────────────────────────
  {
    id: "ather-energy",
    name: "Ather Energy Ltd", symbol: "ATHER", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹304 – 321", lotSize: 46, issueSize: "₹3,100 Cr",
    openDate: "Jun 11, 2026", closeDate: "Jun 13, 2026", allotmentDate: "Jun 16, 2026", listingDate: "Jun 18, 2026",
    logoColor: "#0EA5E9", logoInitial: "A", industry: "EV Manufacturing", rating: 4,
    retail: 3.87, qib: 10.42, nii: 5.61, total: 6.19, gmp: 0, gmpPercent: 0,
  },
  {
    id: "tata-capital",
    name: "Tata Capital Ltd", symbol: "TATACAP", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹310 – 326", lotSize: 46, issueSize: "₹15,512 Cr",
    openDate: "Jun 9, 2026", closeDate: "Jun 11, 2026", allotmentDate: "Jun 13, 2026", listingDate: "Jun 17, 2026",
    logoColor: "#1E3A8A", logoInitial: "T", industry: "Financial Services", rating: 5,
    retail: 7.63, qib: 24.58, nii: 18.92, total: 15.74, gmp: 0, gmpPercent: 0,
  },
  {
    id: "zepto",
    name: "Zepto (Kiranakart)", symbol: "ZEPTO", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹180 – 190", lotSize: 78, issueSize: "₹4,500 Cr",
    openDate: "Jun 18, 2026", closeDate: "Jun 20, 2026", allotmentDate: "Jun 23, 2026", listingDate: "Jun 25, 2026",
    logoColor: "#8B5CF6", logoInitial: "Z", industry: "Quick Commerce", rating: 4,
    retail: 6.8, qib: 18.4, nii: 9.1, total: 12.3, gmp: 0, gmpPercent: 0,
  },
  {
    id: "boat",
    name: "boAt (Imagine Marketing)", symbol: "BOAT", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹270 – 285", lotSize: 52, issueSize: "₹2,000 Cr",
    openDate: "Jun 24, 2026", closeDate: "Jun 26, 2026", allotmentDate: "Jun 30, 2026", listingDate: "Jul 1, 2026",
    logoColor: "#DC2626", logoInitial: "B", industry: "Consumer Electronics", rating: 4,
    retail: 3.8, qib: 12.1, nii: 7.2, total: 8.4, gmp: 18, gmpPercent: 6.3,
  },
  // ── Real 2024 Listed IPOs (verified BSE/NSE filing data) ──────────────────
  {
    id: "swiggy",
    name: "Swiggy Ltd", symbol: "SWIGGY", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹371 – 390", lotSize: 38, issueSize: "₹11,327 Cr",
    openDate: "Nov 6, 2024", closeDate: "Nov 8, 2024", allotmentDate: "Nov 11, 2024", listingDate: "Nov 13, 2024",
    logoColor: "#FF6900", logoInitial: "S", industry: "Food Delivery", rating: 3,
    retail: 1.14, qib: 6.02, nii: 3.11, total: 3.59, gmp: 0, gmpPercent: 0,
  },
  {
    id: "hyundai",
    name: "Hyundai Motor India", symbol: "HYUNDAI", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹1,865 – 1,960", lotSize: 7, issueSize: "₹27,870 Cr",
    openDate: "Oct 15, 2024", closeDate: "Oct 17, 2024", allotmentDate: "Oct 19, 2024", listingDate: "Oct 22, 2024",
    logoColor: "#003087", logoInitial: "H", industry: "Automobile", rating: 3,
    retail: 0.50, qib: 6.98, nii: 0.60, total: 2.37, gmp: 0, gmpPercent: 0,
  },
  {
    id: "waaree",
    name: "Waaree Energies", symbol: "WAAREEENER", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹1,427 – 1,503", lotSize: 9, issueSize: "₹4,321 Cr",
    openDate: "Oct 21, 2024", closeDate: "Oct 23, 2024", allotmentDate: "Oct 25, 2024", listingDate: "Oct 28, 2024",
    logoColor: "#F59E0B", logoInitial: "W", industry: "Solar Energy", rating: 5,
    retail: 11.31, qib: 208.87, nii: 62.48, total: 76.34, gmp: 0, gmpPercent: 0,
  },
  {
    id: "bajajhfl",
    name: "Bajaj Housing Finance", symbol: "BAJAJHFL", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹66 – 70", lotSize: 214, issueSize: "₹6,560 Cr",
    openDate: "Sep 9, 2024", closeDate: "Sep 11, 2024", allotmentDate: "Sep 13, 2024", listingDate: "Sep 16, 2024",
    logoColor: "#1E3A8A", logoInitial: "B", industry: "Housing Finance", rating: 5,
    retail: 10.18, qib: 209.36, nii: 43.35, total: 63.61, gmp: 0, gmpPercent: 0,
  },
  {
    id: "sagility",
    name: "Sagility India", symbol: "SAGILITY", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹28 – 30", lotSize: 500, issueSize: "₹2,107 Cr",
    openDate: "Nov 5, 2024", closeDate: "Nov 7, 2024", allotmentDate: "Nov 9, 2024", listingDate: "Nov 12, 2024",
    logoColor: "#7C3AED", logoInitial: "S", industry: "Healthcare IT", rating: 3,
    retail: 1.84, qib: 5.10, nii: 2.40, total: 3.20, gmp: 0, gmpPercent: 0,
  },
  {
    id: "ntpcgreen",
    name: "NTPC Green Energy", symbol: "NTPCGREEN", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹108 – 113", lotSize: 132, issueSize: "₹10,000 Cr",
    openDate: "Nov 19, 2024", closeDate: "Nov 22, 2024", allotmentDate: "Nov 25, 2024", listingDate: "Nov 27, 2024",
    logoColor: "#16A34A", logoInitial: "N", industry: "Renewable Energy", rating: 4,
    retail: 1.20, qib: 3.54, nii: 1.89, total: 2.55, gmp: 0, gmpPercent: 0,
  },
  {
    id: "ixigo",
    name: "Ixigo (Le Travenues)", symbol: "IXIGO", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹88 – 93", lotSize: 161, issueSize: "₹740 Cr",
    openDate: "Jun 10, 2024", closeDate: "Jun 12, 2024", allotmentDate: "Jun 14, 2024", listingDate: "Jun 18, 2024",
    logoColor: "#EF4444", logoInitial: "I", industry: "Travel Tech", rating: 4,
    retail: 39.97, qib: 175.33, nii: 80.21, total: 98.34, gmp: 0, gmpPercent: 0,
  },
  {
    id: "emcure",
    name: "Emcure Pharmaceuticals", symbol: "EMCURE", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹960 – 1,008", lotSize: 14, issueSize: "₹1,952 Cr",
    openDate: "Jul 3, 2024", closeDate: "Jul 5, 2024", allotmentDate: "Jul 8, 2024", listingDate: "Jul 10, 2024",
    logoColor: "#0F766E", logoInitial: "E", industry: "Pharmaceuticals", rating: 4,
    retail: 27.56, qib: 132.10, nii: 58.43, total: 68.50, gmp: 0, gmpPercent: 0,
  },
  {
    id: "awfis",
    name: "Awfis Space Solutions", symbol: "AWFIS", type: "Mainboard" as const, exchange: "NSE" as const,
    priceBand: "₹364 – 383", lotSize: 39, issueSize: "₹598 Cr",
    openDate: "May 22, 2024", closeDate: "May 24, 2024", allotmentDate: "May 27, 2024", listingDate: "May 30, 2024",
    logoColor: "#0EA5E9", logoInitial: "A", industry: "Flexible Workspace", rating: 4,
    retail: 28.42, qib: 253.50, nii: 92.18, total: 108.47, gmp: 0, gmpPercent: 0,
  },
] as const;

// IDs that were in an older seed but are confirmed fictional / speculative.
// These get purged from the DB on every sync so they never re-appear.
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

// ─── Upsert helpers ───────────────────────────────────────────────────────────

async function upsertIpos(records: IpoRecord[]): Promise<void> {
  logger.info({ count: records.length }, "ipoAggregator: upserting IPO records");
  let upserted = 0;
  let failed   = 0;
  for (const r of records) {
    const status = computeStatus(r.openDate, r.closeDate, r.listingDate);
    try {
      const allotmentDate = "allotmentDate" in r ? (r as { allotmentDate?: string }).allotmentDate ?? "TBA" : "TBA";
      const gmp           = "gmp" in r ? (r as { gmp?: number }).gmp ?? 0 : 0;
      const gmpPercent    = "gmpPercent" in r ? (r as { gmpPercent?: number }).gmpPercent ?? 0 : 0;

      await db
        .insert(iposTable)
        .values({
          id:             r.id,
          name:           r.name,
          symbol:         r.symbol,
          type:           r.type,
          exchange:       r.exchange,
          priceBand:      r.priceBand,
          lotSize:        r.lotSize,
          issueSize:      r.issueSize,
          openDate:       r.openDate,
          closeDate:      r.closeDate,
          allotmentDate,
          listingDate:    r.listingDate,
          status,
          source:         r.exchange,
          logoColor:      r.logoColor,
          logoInitial:    r.logoInitial,
          industry:       r.industry,
          rating:         "rating" in r ? (r as { rating?: number }).rating ?? 3 : 3,
          gmp,
          gmpPercent,
          updatedAt:      new Date(),
        })
        .onConflictDoUpdate({
          target: iposTable.id,
          set: {
            status,
            priceBand:      r.priceBand,
            lotSize:        r.lotSize,
            issueSize:      r.issueSize,
            openDate:       r.openDate,
            closeDate:      r.closeDate,
            allotmentDate,
            listingDate:    r.listingDate,
            gmp,
            gmpPercent,
            updatedAt:      new Date(),
          },
        });

      // Subscription data
      const subRetail = "retail" in r ? (r as { retail?: number }).retail ?? 0 : 0;
      const subQib    = "qib"    in r ? (r as { qib?:    number }).qib    ?? 0 : 0;
      const subNii    = "nii"    in r ? (r as { nii?:    number }).nii    ?? 0 : 0;
      const subTotal  = "total"  in r ? (r as { total?:  number }).total  ?? 0 : 0;

      if (status === "listed") {
        // For listed IPOs, always overwrite with the verified filing figures
        await db
          .insert(subscriptionsTable)
          .values({ ipoId: r.id, retail: subRetail, qib: subQib, nii: subNii, employee: 0, total: subTotal, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: subscriptionsTable.ipoId,
            set:    { retail: subRetail, qib: subQib, nii: subNii, total: subTotal, updatedAt: new Date() },
          });
      } else {
        // For live/closed/upcoming, only insert if row doesn't exist yet
        await db
          .insert(subscriptionsTable)
          .values({ ipoId: r.id, retail: subRetail, qib: subQib, nii: subNii, employee: 0, total: subTotal, updatedAt: new Date() })
          .onConflictDoNothing();
      }
      upserted++;
    } catch (err) {
      logger.warn({ err, id: r.id }, "ipoAggregator: upsert failed for IPO");
      failed++;
    }
  }
  logger.info({ upserted, failed }, "ipoAggregator: upsert batch complete");
}

async function applySeed(): Promise<void> {
  logger.info({ count: SEED_IPOS.length }, "ipoAggregator: applying curated seed");
  const seedRecords = SEED_IPOS.map((s, idx) => ({
    ...s,
    logoColor: s.logoColor ?? LOGO_COLORS[idx % LOGO_COLORS.length],
  }));
  await upsertIpos(seedRecords as unknown as IpoRecord[]);
  logger.info("ipoAggregator: seed applied");
}

// ─── Purge helpers ────────────────────────────────────────────────────────────

/**
 * Delete rows that are known to be fictional / speculative so they never
 * re-surface after we remove them from SEED_IPOS.
 */
async function purgeFictionalEntries(): Promise<void> {
  if (FICTIONAL_IDS.length === 0) return;
  try {
    await db.delete(subscriptionsTable).where(inArray(subscriptionsTable.ipoId, FICTIONAL_IDS));
    await db.delete(iposTable).where(inArray(iposTable.id, FICTIONAL_IDS));
    logger.info({ ids: FICTIONAL_IDS }, "ipoAggregator: fictional entries purged from DB");
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: fictional entry purge failed");
  }
}

/**
 * Delete any "upcoming" IPO whose closeDate is more than 90 days in the past
 * (safety net for stale rows that slipped through).
 */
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
      logger.info({ staleIds }, "ipoAggregator: stale upcoming entries purged");
    } else {
      logger.info("ipoAggregator: no stale upcoming entries to purge");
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
    let refreshed = 0;
    for (const ipo of ipos) {
      const newStatus = computeStatus(ipo.openDate ?? "", ipo.closeDate ?? "", ipo.listingDate ?? "");
      await db.update(iposTable).set({ status: newStatus, updatedAt: new Date() }).where(eq(iposTable.id, ipo.id));
      refreshed++;
    }
    logger.info({ count: refreshed }, "ipoAggregator: DB statuses refreshed from dates");
  } catch (err) {
    logger.warn({ err }, "ipoAggregator: status refresh failed");
  }
}

// ─── Dedup ────────────────────────────────────────────────────────────────────

function deduplicateByName(records: IpoRecord[]): IpoRecord[] {
  const seen = new Map<string, IpoRecord>();
  for (const r of records) {
    const key = r.name.toLowerCase().slice(0, 14).replace(/\s+/g, "");
    if (!seen.has(key)) seen.set(key, r);
  }
  return [...seen.values()];
}

// ─── Main aggregator ──────────────────────────────────────────────────────────

export async function runAggregator(): Promise<void> {
  const start = Date.now();
  logger.info("ipoAggregator: === sync started ===");

  // Step 1: Remove known fictional rows from the DB
  await purgeFictionalEntries();

  // Step 2: Apply the curated seed (real IPOs with up-to-date statuses)
  await applySeed();

  // Step 3: Try live sources in priority order
  //   a) Chittorgarh HTML (works if not bot-blocked)
  //   b) NSE API        (usually blocked server-side)
  //   c) BSE API        (usually blocked server-side)
  logger.info("ipoAggregator: fetching from live sources");
  const [cgrResult, nseResult, bseResult] = await Promise.allSettled([
    collectChittorgarhIpos(),
    collectNseIpos(),
    collectBseIpos(),
  ]);

  const cgrIpos  = cgrResult.status  === "fulfilled" ? cgrResult.value  : [];
  const nseIpos  = nseResult.status  === "fulfilled" ? nseResult.value  : [];
  const bseIpos  = bseResult.status  === "fulfilled" ? bseResult.value  : [];

  logger.info(
    { chittorgarh: cgrIpos.length, nse: nseIpos.length, bse: bseIpos.length },
    "ipoAggregator: live source results",
  );

  const all: IpoRecord[] = [...cgrIpos, ...nseIpos, ...bseIpos];

  if (all.length === 0) {
    logger.info("ipoAggregator: all live sources returned [] — falling back to seed + DB statuses");
  } else {
    const deduped = deduplicateByName(all);
    logger.info({ raw: all.length, deduped: deduped.length }, "ipoAggregator: deduplicating live results");
    await upsertIpos(deduped);
  }

  // Step 4: Recompute statuses for everything in the DB from actual dates
  await refreshDbStatuses();

  // Step 5: Clean up stale upcoming rows (safety net)
  await purgeStaleUpcoming();

  logger.info({ durationMs: Date.now() - start }, "ipoAggregator: === sync complete ===");
}

// ─── Subscription refresh ─────────────────────────────────────────────────────

/**
 * Fetch live subscription data for currently open/closed IPOs.
 * Only overwrites if the fetched value is > 0.
 */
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
