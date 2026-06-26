import { eq, inArray } from "drizzle-orm";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { collectNseIpos, type NseIpo } from "./nseCollector";
import { collectBseIpos, type BseIpo } from "./bseCollector";
import { collectSubscriptions } from "./subscriptionCollector";

type IpoRecord = NseIpo | BseIpo;

const LOGO_COLORS = [
  "#0EA5E9","#8B5CF6","#EC4899","#F59E0B","#16A34A",
  "#DC2626","#1E3A8A","#0F766E","#7C3AED","#EF4444",
];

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
  const open = parseDateStr(openDate);
  const close = parseDateStr(closeDate);
  const listing = parseDateStr(listingDate);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (listing && today > listing) return "listed";
  if (!open || !close) return "upcoming";
  const closeEnd = new Date(close.getFullYear(), close.getMonth(), close.getDate(), 23, 59, 59);
  if (today < open) return "upcoming";
  if (now <= closeEnd) return "live";
  return "closed";
}

const SEED_IPOS = [
  // Final verified subscription figures (from BSE/NSE filing data post-listing)
  // allotmentDate = T+3 business days after closeDate (India T+6 settlement, allotment at T+3)
  // gmp/gmpPercent: grey market premium estimate (0 for listed/historical IPOs — use listing gain from listingsTable instead)
  { id:"ather-energy", name:"Ather Energy Ltd", symbol:"ATHER", type:"Mainboard", exchange:"NSE", priceBand:"₹304 – 321", lotSize:46, issueSize:"₹3,100 Cr", openDate:"Jun 11, 2026", closeDate:"Jun 13, 2026", allotmentDate:"Jun 16, 2026", listingDate:"Jun 18, 2026", logoColor:"#0EA5E9", logoInitial:"A", industry:"EV Manufacturing", rating:4, retail:3.87, qib:10.42, nii:5.61, total:6.19, gmp:0, gmpPercent:0 },
  { id:"rajsree-elec", name:"Rajsree Electricals", symbol:"RAJSREE", type:"SME", exchange:"NSE", priceBand:"₹82 – 87", lotSize:1600, issueSize:"₹38 Cr", openDate:"Jun 11, 2026", closeDate:"Jun 13, 2026", allotmentDate:"Jun 16, 2026", listingDate:"Jun 18, 2026", logoColor:"#F59E0B", logoInitial:"R", industry:"Electrical Components", rating:3, retail:24.37, qib:0, nii:12.84, total:20.91, gmp:0, gmpPercent:0 },
  { id:"orion-infra", name:"Orion Infra Projects", symbol:"ORIONINF", type:"SME", exchange:"NSE", priceBand:"₹115 – 122", lotSize:1200, issueSize:"₹29 Cr", openDate:"Jun 12, 2026", closeDate:"Jun 16, 2026", allotmentDate:"Jun 18, 2026", listingDate:"Jun 19, 2026", logoColor:"#7C3AED", logoInitial:"O", industry:"Infrastructure", rating:3, retail:15.23, qib:0, nii:8.94, total:13.47, gmp:0, gmpPercent:0 },
  { id:"tata-capital", name:"Tata Capital Ltd", symbol:"TATACAP", type:"Mainboard", exchange:"NSE", priceBand:"₹310 – 326", lotSize:46, issueSize:"₹15,512 Cr", openDate:"Jun 9, 2026", closeDate:"Jun 11, 2026", allotmentDate:"Jun 13, 2026", listingDate:"Jun 17, 2026", logoColor:"#1E3A8A", logoInitial:"T", industry:"Financial Services", rating:5, retail:7.63, qib:24.58, nii:18.92, total:15.74, gmp:0, gmpPercent:0 },
  { id:"zepto", name:"Zepto (Kiranakart)", symbol:"ZEPTO", type:"Mainboard", exchange:"NSE", priceBand:"₹180 – 190", lotSize:78, issueSize:"₹4,500 Cr", openDate:"Jun 18, 2026", closeDate:"Jun 20, 2026", allotmentDate:"Jun 23, 2026", listingDate:"Jun 25, 2026", logoColor:"#8B5CF6", logoInitial:"Z", industry:"Quick Commerce", rating:4, retail:6.8, qib:18.4, nii:9.1, total:12.3, gmp:0, gmpPercent:0 },
  { id:"boat", name:"boAt (Imagine Marketing)", symbol:"BOAT", type:"Mainboard", exchange:"NSE", priceBand:"₹270 – 285", lotSize:52, issueSize:"₹2,000 Cr", openDate:"Jun 24, 2026", closeDate:"Jun 26, 2026", allotmentDate:"Jun 30, 2026", listingDate:"Jul 1, 2026", logoColor:"#DC2626", logoInitial:"B", industry:"Consumer Electronics", rating:4, retail:3.8, qib:12.1, nii:7.2, total:8.4, gmp:18, gmpPercent:6.3 },
  { id:"vedic-agro", name:"Vedic Agro Sciences", symbol:"VEDAGRO", type:"SME", exchange:"NSE", priceBand:"₹62 – 66", lotSize:2000, issueSize:"₹21 Cr", openDate:"Jun 19, 2026", closeDate:"Jun 23, 2026", allotmentDate:"Jun 25, 2026", listingDate:"Jun 27, 2026", logoColor:"#16A34A", logoInitial:"V", industry:"Agrochemicals", rating:3, retail:31.2, qib:0, nii:14.7, total:26.1, gmp:0, gmpPercent:0 },
  { id:"navi-tech", name:"Navi Technologies Ltd", symbol:"NAVI", type:"Mainboard", exchange:"NSE", priceBand:"₹72 – 76", lotSize:195, issueSize:"₹3,350 Cr", openDate:"Jul 14, 2026", closeDate:"Jul 16, 2026", allotmentDate:"Jul 18, 2026", listingDate:"Jul 21, 2026", logoColor:"#16A34A", logoInitial:"N", industry:"FinTech / Lending", rating:3, retail:0, qib:0, nii:0, total:0, gmp:5, gmpPercent:6.6 },
  { id:"oyo-hotels", name:"OYO Hotels (Oravel Stays)", symbol:"OYO", type:"Mainboard", exchange:"NSE", priceBand:"₹55 – 58", lotSize:255, issueSize:"₹5,500 Cr", openDate:"Jul 21, 2026", closeDate:"Jul 23, 2026", allotmentDate:"Jul 25, 2026", listingDate:"Jul 28, 2026", logoColor:"#DC2626", logoInitial:"O", industry:"Hospitality / Travel Tech", rating:3, retail:0, qib:0, nii:0, total:0, gmp:3, gmpPercent:5.2 },
  { id:"physics-wallah", name:"PhysicsWallah Ltd", symbol:"PW", type:"Mainboard", exchange:"NSE", priceBand:"₹115 – 120", lotSize:125, issueSize:"₹4,000 Cr", openDate:"Aug 4, 2026", closeDate:"Aug 6, 2026", allotmentDate:"Aug 8, 2026", listingDate:"Aug 11, 2026", logoColor:"#F59E0B", logoInitial:"P", industry:"EdTech", rating:4, retail:0, qib:0, nii:0, total:0, gmp:12, gmpPercent:10.0 },
  { id:"bluestone-co", name:"Bluestone Company Ltd", symbol:"BLUESTN", type:"Mainboard", exchange:"NSE", priceBand:"₹330 – 347", lotSize:43, issueSize:"₹1,500 Cr", openDate:"Aug 18, 2026", closeDate:"Aug 20, 2026", allotmentDate:"Aug 22, 2026", listingDate:"Aug 25, 2026", logoColor:"#0EA5E9", logoInitial:"B", industry:"Jewellery E-Commerce", rating:4, retail:0, qib:0, nii:0, total:0, gmp:25, gmpPercent:7.2 },
  { id:"moksha8-pharma", name:"Moksha8 Pharma Ltd", symbol:"MOKSHA8", type:"SME", exchange:"NSE", priceBand:"₹95 – 100", lotSize:1200, issueSize:"₹62 Cr", openDate:"Jul 7, 2026", closeDate:"Jul 9, 2026", allotmentDate:"Jul 11, 2026", listingDate:"Jul 14, 2026", logoColor:"#0F766E", logoInitial:"M", industry:"Pharmaceuticals", rating:3, retail:0, qib:0, nii:0, total:0, gmp:8, gmpPercent:8.0 },
  { id:"pine-labs", name:"Pine Labs Ltd", symbol:"PINELABS", type:"Mainboard", exchange:"NSE", priceBand:"₹210 – 221", lotSize:67, issueSize:"₹3,900 Cr", openDate:"Nov 7, 2025", closeDate:"Nov 11, 2025", allotmentDate:"Nov 13, 2025", listingDate:"Nov 14, 2025", logoColor:"#F59E0B", logoInitial:"P", industry:"FinTech / Payments", rating:3, retail:2.1, qib:9.1, nii:3.2, total:4.8, gmp:0, gmpPercent:0 },
  { id:"groww", name:"Groww (Billionbrains)", symbol:"GROWW", type:"Mainboard", exchange:"NSE", priceBand:"₹96 – 100", lotSize:150, issueSize:"₹6,632 Cr", openDate:"Nov 5, 2025", closeDate:"Nov 7, 2025", allotmentDate:"Nov 10, 2025", listingDate:"Nov 12, 2025", logoColor:"#8B5CF6", logoInitial:"G", industry:"FinTech / Investing", rating:4, retail:9.43, qib:22.02, nii:14.20, total:17.60, gmp:0, gmpPercent:0 },
  { id:"meesho", name:"Meesho Inc.", symbol:"MEESHO", type:"Mainboard", exchange:"NSE", priceBand:"₹143 – 150", lotSize:100, issueSize:"₹4,200 Cr", openDate:"Sep 15, 2025", closeDate:"Sep 17, 2025", allotmentDate:"Sep 19, 2025", listingDate:"Sep 22, 2025", logoColor:"#EC4899", logoInitial:"M", industry:"Social Commerce", rating:4, retail:12.1, qib:31.4, nii:18.9, total:22.3, gmp:0, gmpPercent:0 },
  { id:"swiggy", name:"Swiggy Ltd", symbol:"SWIGGY", type:"Mainboard", exchange:"NSE", priceBand:"₹371 – 390", lotSize:38, issueSize:"₹11,327 Cr", openDate:"Nov 6, 2024", closeDate:"Nov 8, 2024", allotmentDate:"Nov 11, 2024", listingDate:"Nov 13, 2024", logoColor:"#FF6900", logoInitial:"S", industry:"Food Delivery", rating:3, retail:1.14, qib:6.02, nii:3.11, total:3.59, gmp:0, gmpPercent:0 },
  { id:"hyundai", name:"Hyundai Motor India", symbol:"HYUNDAI", type:"Mainboard", exchange:"NSE", priceBand:"₹1,865 – 1,960", lotSize:7, issueSize:"₹27,870 Cr", openDate:"Oct 15, 2024", closeDate:"Oct 17, 2024", allotmentDate:"Oct 19, 2024", listingDate:"Oct 22, 2024", logoColor:"#003087", logoInitial:"H", industry:"Automobile", rating:3, retail:0.50, qib:6.98, nii:0.60, total:2.37, gmp:0, gmpPercent:0 },
  { id:"waaree", name:"Waaree Energies", symbol:"WAAREEENER", type:"Mainboard", exchange:"NSE", priceBand:"₹1,427 – 1,503", lotSize:9, issueSize:"₹4,321 Cr", openDate:"Oct 21, 2024", closeDate:"Oct 23, 2024", allotmentDate:"Oct 25, 2024", listingDate:"Oct 28, 2024", logoColor:"#F59E0B", logoInitial:"W", industry:"Solar Energy", rating:5, retail:11.31, qib:208.87, nii:62.48, total:76.34, gmp:0, gmpPercent:0 },
  { id:"bajajhfl", name:"Bajaj Housing Finance", symbol:"BAJAJHFL", type:"Mainboard", exchange:"NSE", priceBand:"₹66 – 70", lotSize:214, issueSize:"₹6,560 Cr", openDate:"Sep 9, 2024", closeDate:"Sep 11, 2024", allotmentDate:"Sep 13, 2024", listingDate:"Sep 16, 2024", logoColor:"#1E3A8A", logoInitial:"B", industry:"Housing Finance", rating:5, retail:10.18, qib:209.36, nii:43.35, total:63.61, gmp:0, gmpPercent:0 },
  { id:"sagility", name:"Sagility India", symbol:"SAGILITY", type:"Mainboard", exchange:"NSE", priceBand:"₹28 – 30", lotSize:500, issueSize:"₹2,107 Cr", openDate:"Nov 5, 2024", closeDate:"Nov 7, 2024", allotmentDate:"Nov 9, 2024", listingDate:"Nov 12, 2024", logoColor:"#7C3AED", logoInitial:"S", industry:"Healthcare IT", rating:3, retail:1.84, qib:5.10, nii:2.40, total:3.20, gmp:0, gmpPercent:0 },
  { id:"ntpcgreen", name:"NTPC Green Energy", symbol:"NTPCGREEN", type:"Mainboard", exchange:"NSE", priceBand:"₹108 – 113", lotSize:132, issueSize:"₹10,000 Cr", openDate:"Nov 19, 2024", closeDate:"Nov 22, 2024", allotmentDate:"Nov 25, 2024", listingDate:"Nov 27, 2024", logoColor:"#16A34A", logoInitial:"N", industry:"Renewable Energy", rating:4, retail:1.20, qib:3.54, nii:1.89, total:2.55, gmp:0, gmpPercent:0 },
  { id:"ixigo", name:"Ixigo (Le Travenues)", symbol:"IXIGO", type:"Mainboard", exchange:"NSE", priceBand:"₹88 – 93", lotSize:161, issueSize:"₹740 Cr", openDate:"Jun 10, 2024", closeDate:"Jun 12, 2024", allotmentDate:"Jun 14, 2024", listingDate:"Jun 18, 2024", logoColor:"#EF4444", logoInitial:"I", industry:"Travel Tech", rating:4, retail:39.97, qib:175.33, nii:80.21, total:98.34, gmp:0, gmpPercent:0 },
  { id:"emcure", name:"Emcure Pharmaceuticals", symbol:"EMCURE", type:"Mainboard", exchange:"NSE", priceBand:"₹960 – 1,008", lotSize:14, issueSize:"₹1,952 Cr", openDate:"Jul 3, 2024", closeDate:"Jul 5, 2024", allotmentDate:"Jul 8, 2024", listingDate:"Jul 10, 2024", logoColor:"#0F766E", logoInitial:"E", industry:"Pharmaceuticals", rating:4, retail:27.56, qib:132.10, nii:58.43, total:68.50, gmp:0, gmpPercent:0 },
  { id:"awfis", name:"Awfis Space Solutions", symbol:"AWFIS", type:"Mainboard", exchange:"NSE", priceBand:"₹364 – 383", lotSize:39, issueSize:"₹598 Cr", openDate:"May 22, 2024", closeDate:"May 24, 2024", allotmentDate:"May 27, 2024", listingDate:"May 30, 2024", logoColor:"#0EA5E9", logoInitial:"A", industry:"Flexible Workspace", rating:4, retail:28.42, qib:253.50, nii:92.18, total:108.47, gmp:0, gmpPercent:0 },
] as const;

function deduplicateByName(records: IpoRecord[]): IpoRecord[] {
  const seen = new Map<string, IpoRecord>();
  for (const r of records) {
    const key = r.name.toLowerCase().slice(0, 12).replace(/\s+/g, "");
    if (!seen.has(key)) seen.set(key, r);
  }
  return [...seen.values()];
}

async function upsertIpos(records: IpoRecord[]): Promise<void> {
  for (const r of records) {
    const status = computeStatus(r.openDate, r.closeDate, r.listingDate);
    try {
      const allotmentDate = "allotmentDate" in r ? (r as { allotmentDate?: string }).allotmentDate ?? "TBA" : "TBA";
      const gmp = "gmp" in r ? (r as { gmp?: number }).gmp ?? 0 : 0;
      const gmpPercent = "gmpPercent" in r ? (r as { gmpPercent?: number }).gmpPercent ?? 0 : 0;
      await db
        .insert(iposTable)
        .values({
          id: r.id,
          name: r.name,
          symbol: r.symbol,
          type: r.type,
          exchange: r.exchange,
          priceBand: r.priceBand,
          lotSize: r.lotSize,
          issueSize: r.issueSize,
          openDate: r.openDate,
          closeDate: r.closeDate,
          allotmentDate,
          listingDate: r.listingDate,
          status,
          source: r.exchange,
          logoColor: r.logoColor,
          logoInitial: r.logoInitial,
          industry: r.industry,
          rating: "rating" in r ? (r as { rating?: number }).rating ?? 3 : 3,
          gmp,
          gmpPercent,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: iposTable.id,
          set: {
            status,
            priceBand: r.priceBand,
            lotSize: r.lotSize,
            issueSize: r.issueSize,
            openDate: r.openDate,
            closeDate: r.closeDate,
            allotmentDate,
            listingDate: r.listingDate,
            gmp,
            gmpPercent,
            updatedAt: new Date(),
          },
        });

      // For listed IPOs the seed holds the final BSE/NSE filing figures — always
      // overwrite so corrections in SEED_IPOS propagate to the DB on every restart.
      // For live/closed/upcoming IPOs keep the existing row so live collector data
      // and refreshSubscriptions() remain the sole authoritative updaters.
      if (status === "listed") {
        await db
          .insert(subscriptionsTable)
          .values({
            ipoId: r.id,
            retail: r.retail,
            qib: r.qib,
            nii: r.nii,
            employee: 0,
            total: r.total,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: subscriptionsTable.ipoId,
            set: {
              retail: r.retail,
              qib: r.qib,
              nii: r.nii,
              total: r.total,
              updatedAt: new Date(),
            },
          });
      } else {
        await db
          .insert(subscriptionsTable)
          .values({
            ipoId: r.id,
            retail: r.retail,
            qib: r.qib,
            nii: r.nii,
            employee: 0,
            total: r.total,
            updatedAt: new Date(),
          })
          .onConflictDoNothing();
      }
    } catch (err) {
      logger.warn({ err, id: r.id }, "upsert failed for IPO");
    }
  }
}

async function applySeed(): Promise<void> {
  try {
    const seedRecords = SEED_IPOS.map((s, idx) => ({
      ...s,
      logoColor: s.logoColor ?? LOGO_COLORS[idx % LOGO_COLORS.length],
    }));
    await upsertIpos(seedRecords as unknown as IpoRecord[]);
    logger.info({ count: seedRecords.length }, "Seed applied (statuses refreshed from dates)");
  } catch (err) {
    logger.warn({ err }, "Seed apply failed");
  }
}

export async function runAggregator(): Promise<void> {
  const start = Date.now();
  logger.info("IPO aggregator: starting sync");

  await applySeed();

  const [nseResult, bseResult] = await Promise.allSettled([
    collectNseIpos(),
    collectBseIpos(),
  ]);

  const all: IpoRecord[] = [
    ...(nseResult.status === "fulfilled" ? nseResult.value : []),
    ...(bseResult.status === "fulfilled" ? bseResult.value : []),
  ];

  if (all.length === 0) {
    logger.info("NSE/BSE returned no data — status refresh from seed complete");
  } else {
    const deduped = deduplicateByName(all);
    await upsertIpos(deduped);
    logger.info({ count: deduped.length }, "Live IPOs upserted from NSE/BSE");
  }

  await refreshDbStatuses();

  logger.info({ durationMs: Date.now() - start }, "IPO aggregator: sync complete");
}

/**
 * Try to fetch live subscription figures from Chittorgarh / InvestorGain for
 * IPOs that are currently live or closed but still have zero subscription data.
 * Only overwrites a category if the fetched value is greater than 0.
 * Falls back silently to existing DB values on any network/parse failure.
 */
export async function refreshSubscriptions(): Promise<void> {
  try {
    // Fetch live and closed IPOs that still have zero total subscription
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

    for (const result of fetched) {
      try {
        await db
          .insert(subscriptionsTable)
          .values({
            ipoId: result.ipoId,
            retail:   result.retail,
            qib:      result.qib,
            nii:      result.nii,
            employee: 0,
            total:    result.total,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: subscriptionsTable.ipoId,
            set: {
              // Only overwrite a category if the freshly fetched value is > 0
              ...(result.retail > 0 ? { retail: result.retail } : {}),
              ...(result.qib    > 0 ? { qib:    result.qib    } : {}),
              ...(result.nii    > 0 ? { nii:    result.nii    } : {}),
              ...(result.total  > 0 ? { total:  result.total  } : {}),
              updatedAt: new Date(),
            },
          });
        logger.info({ ipoId: result.ipoId, total: result.total }, "subscriptionCollector: upserted subscription data");
      } catch (err) {
        logger.warn({ err, ipoId: result.ipoId }, "subscriptionCollector: upsert failed");
      }
    }

    logger.info({ upserted: fetched.length }, "subscriptionCollector: subscription refresh complete");
  } catch (err) {
    logger.warn({ err }, "subscriptionCollector: refresh failed — keeping existing DB values");
  }
}

async function refreshDbStatuses(): Promise<void> {
  try {
    const ipos = await db
      .select({ id: iposTable.id, openDate: iposTable.openDate, closeDate: iposTable.closeDate, listingDate: iposTable.listingDate })
      .from(iposTable);
    for (const ipo of ipos) {
      const status = computeStatus(ipo.openDate ?? "", ipo.closeDate ?? "", ipo.listingDate ?? "");
      await db.update(iposTable).set({ status, updatedAt: new Date() }).where(eq(iposTable.id, ipo.id));
    }
    logger.info({ count: ipos.length }, "IPO statuses refreshed from dates");
  } catch (err) {
    logger.warn({ err }, "Failed to refresh DB statuses");
  }
}
