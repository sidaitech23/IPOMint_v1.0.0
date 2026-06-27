import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable, listingsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { getNews } from "../services/newsService";
import { runAggregator, getSyncStatus, getProviderHealth } from "../collectors/ipoAggregator";
import { computeLiveStatus } from "../lib/ipoDateUtils";

const router = Router();

// ─── Types ────────────────────────────────────────────────────────────────────

interface YFPrice {
  price: number;
  change: number;
  changePercent: number;
}

// ─── Yahoo Finance — Live Prices ──────────────────────────────────────────────

// Yahoo Finance live-price symbols — only populated dynamically from live provider data.
// Do NOT hardcode seeded IPO IDs here; they should not exist in the DB.
const YAHOO_SYMBOLS: Record<string, string> = {};

const priceCache = new Map<string, { data: YFPrice; fetchedAt: number }>();
const PRICE_TTL = 2 * 60 * 1000;

async function fetchYahooPrice(symbol: string): Promise<YFPrice | null> {
  const cached = priceCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < PRICE_TTL) return cached.data;
  try {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1m&range=1d`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const json = await res.json() as { chart: { result: Array<{ meta: { regularMarketPrice: number; chartPreviousClose: number } }> | null } };
    const meta = json.chart?.result?.[0]?.meta;
    if (!meta) return null;
    const price = meta.regularMarketPrice;
    const prev = meta.chartPreviousClose;
    const change = price - prev;
    const data: YFPrice = {
      price: Math.round(price * 100) / 100,
      change: Math.round(change * 100) / 100,
      changePercent: Math.round((change / prev) * 10000) / 100,
    };
    priceCache.set(symbol, { data, fetchedAt: Date.now() });
    return data;
  } catch {
    return null;
  }
}

async function batchFetchPrices(ids: string[]): Promise<Map<string, YFPrice>> {
  const map = new Map<string, YFPrice>();
  const results = await Promise.allSettled(
    ids.map(async (id) => {
      const sym = YAHOO_SYMBOLS[id];
      if (!sym) return null;
      const price = await fetchYahooPrice(sym);
      return price ? { id, price } : null;
    })
  );
  for (const r of results) {
    if (r.status === "fulfilled" && r.value) map.set(r.value.id, r.value.price);
  }
  return map;
}

// ─── Cache Invalidation ───────────────────────────────────────────────────────

export function clearIpoCache(): void {
  ipoCache = null;
  logger.info("IPO cache cleared");
}

// ─── IPO Data from DB ─────────────────────────────────────────────────────────

interface IpoRow {
  id: string;
  name: string;
  symbol: string | null;
  type: string;
  exchange: string;
  priceBand: string | null;
  lotSize: number | null;
  issueSize: string | null;
  openDate: string | null;
  closeDate: string | null;
  allotmentDate: string | null;
  listingDate: string | null;
  status: string;
  logoColor: string | null;
  logoInitial: string | null;
  industry: string | null;
  rating: number | null;
  storedGmp: number | null;
  storedGmpPercent: number | null;
  updatedAt: Date | null;
  subscriptionUpdatedAt: Date | null;
  retail: number | null;
  qib: number | null;
  nii: number | null;
  total: number | null;
  listingPrice: number | null;
  closePrice: number | null;
  gainPercent: number | null;
}

let ipoCache: { data: IpoRow[]; fetchedAt: number } | null = null;
const IPO_TTL = 60 * 1000;

async function fetchIposFromDb(forceRefresh = false): Promise<IpoRow[]> {
  if (!forceRefresh && ipoCache && Date.now() - ipoCache.fetchedAt < IPO_TTL) {
    logger.info("IPO cache hit");
    return ipoCache.data;
  }
  try {
    const rows = await db
      .select({
        id: iposTable.id,
        name: iposTable.name,
        symbol: iposTable.symbol,
        type: iposTable.type,
        exchange: iposTable.exchange,
        priceBand: iposTable.priceBand,
        lotSize: iposTable.lotSize,
        issueSize: iposTable.issueSize,
        openDate: iposTable.openDate,
        closeDate: iposTable.closeDate,
        allotmentDate: iposTable.allotmentDate,
        listingDate: iposTable.listingDate,
        status: iposTable.status,
        logoColor: iposTable.logoColor,
        logoInitial: iposTable.logoInitial,
        industry: iposTable.industry,
        rating: iposTable.rating,
        storedGmp: iposTable.gmp,
        storedGmpPercent: iposTable.gmpPercent,
        updatedAt: iposTable.updatedAt,
        subscriptionUpdatedAt: subscriptionsTable.updatedAt,
        retail: subscriptionsTable.retail,
        qib: subscriptionsTable.qib,
        nii: subscriptionsTable.nii,
        total: subscriptionsTable.total,
        listingPrice: listingsTable.listingPrice,
        closePrice: listingsTable.closePrice,
        gainPercent: listingsTable.gainPercent,
      })
      .from(iposTable)
      .leftJoin(subscriptionsTable, eq(iposTable.id, subscriptionsTable.ipoId))
      .leftJoin(listingsTable, eq(iposTable.id, listingsTable.ipoId));

    ipoCache = { data: rows, fetchedAt: Date.now() };
    logger.info({ count: rows.length, forced: forceRefresh }, "IPO data loaded from DB");
    return rows;
  } catch (err) {
    logger.error({ err }, "DB read failed for IPOs");
    return ipoCache?.data ?? [];
  }
}

function mapRowToIpo(row: IpoRow, livePrice: YFPrice | null) {
  const category = row.type?.toLowerCase() === "sme" ? "sme" : "mainboard";

  // For listed IPOs use the actual listing gain from listingsTable (more accurate than GMP estimate).
  // For upcoming/live/closed IPOs use the stored GMP estimate from iposTable.
  let gmp = 0;
  let gmpPercent = 0;
  if (row.gainPercent != null && row.listingPrice != null) {
    gmp = Math.round((row.gainPercent / 100) * row.listingPrice);
    gmpPercent = row.gainPercent;
  } else if ((row.storedGmp ?? 0) !== 0) {
    gmp = row.storedGmp ?? 0;
    gmpPercent = row.storedGmpPercent ?? 0;
  }

  return {
    id: row.id,
    name: row.name,
    ticker: row.symbol ?? row.id.toUpperCase().slice(0, 8),
    symbol: row.symbol ?? row.id.toUpperCase().slice(0, 8),
    type: row.type ?? "Mainboard",
    exchange: row.exchange ?? "NSE",
    logoColor: row.logoColor ?? "#16A34A",
    logoInitial: row.logoInitial ?? row.name.charAt(0).toUpperCase(),
    priceRange: row.priceBand ?? "TBA",
    priceBand: row.priceBand ?? "TBA",
    lotSize: row.lotSize ?? 0,
    issueSize: row.issueSize ?? "TBA",
    openDate: row.openDate ?? "TBA",
    closeDate: row.closeDate ?? "TBA",
    allotmentDate: row.allotmentDate ?? "TBA",
    listingDate: row.listingDate ?? "TBA",
    status: computeLiveStatus(row.openDate, row.closeDate, row.listingDate),
    category,
    subscriptionTimes: row.total ?? 0,
    gmp,
    gmpPercent,
    subscriptionData: {
      retail: row.retail ?? 0,
      qib: row.qib ?? 0,
      nii: row.nii ?? 0,
    },
    industry: row.industry ?? "—",
    rating: row.rating ?? 3,
    lastUpdated: (row.subscriptionUpdatedAt ?? row.updatedAt)?.toISOString() ?? new Date().toISOString(),
    livePrice: livePrice?.price ?? null,
    priceChange: livePrice?.change ?? null,
    priceChangePercent: livePrice?.changePercent ?? null,
  };
}

// ─── Buyback Routes (kept in-memory, NSE/BSE data not accessible server-side) ─

const BUYBACKS = [
  { id:"tcs-bb", name:"TCS Ltd", logoColor:"#0EA5E9", logoInitial:"T", offerPrice:4500, baseMarketPrice:4190, premium:310, premiumPercent:7.4, recordDate:"Jun 10, 2026", openDate:"Jun 13, 2026", closeDate:"Jun 26, 2026", issueSize:"₹17,000 Cr", status:"open" as const, industry:"IT Services" },
  { id:"infosys-bb", name:"Infosys Ltd", logoColor:"#1E3A8A", logoInitial:"I", offerPrice:1850, baseMarketPrice:1720, premium:130, premiumPercent:7.6, recordDate:"Jun 20, 2026", openDate:"Jun 25, 2026", closeDate:"Jul 8, 2026", issueSize:"₹9,300 Cr", status:"upcoming" as const, industry:"IT Services" },
  { id:"hcl-bb", name:"HCL Technologies", logoColor:"#DC2626", logoInitial:"H", offerPrice:1950, baseMarketPrice:1820, premium:130, premiumPercent:7.1, recordDate:"Jul 1, 2026", openDate:"Jul 5, 2026", closeDate:"Jul 18, 2026", issueSize:"₹4,900 Cr", status:"upcoming" as const, industry:"IT Services" },
  { id:"wipro-bb", name:"Wipro Ltd", logoColor:"#7C3AED", logoInitial:"W", offerPrice:550, baseMarketPrice:510, premium:40, premiumPercent:7.8, recordDate:"May 20, 2026", openDate:"May 24, 2026", closeDate:"Jun 5, 2026", issueSize:"₹2,500 Cr", status:"closed" as const, industry:"IT Services" },
  { id:"ltim-bb", name:"LTIMindtree", logoColor:"#0F766E", logoInitial:"L", offerPrice:6200, baseMarketPrice:5800, premium:400, premiumPercent:6.9, recordDate:"Jul 10, 2026", openDate:"Jul 15, 2026", closeDate:"Jul 28, 2026", issueSize:"₹3,800 Cr", status:"upcoming" as const, industry:"IT Services" },
];

const BUYBACK_SYMBOLS: Record<string, string> = {
  "tcs-bb": "TCS.NS",
  "infosys-bb": "INFY.NS",
  "hcl-bb": "HCLTECH.NS",
  "wipro-bb": "WIPRO.NS",
  "ltim-bb": "LTIM.NS",
};

const bbPriceCache = new Map<string, { data: YFPrice; fetchedAt: number }>();

async function fetchBbPrice(symbol: string): Promise<YFPrice | null> {
  const cached = bbPriceCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < PRICE_TTL) return cached.data;
  return fetchYahooPrice(symbol).then((p) => {
    if (p) bbPriceCache.set(symbol, { data: p, fetchedAt: Date.now() });
    return p;
  });
}

// ─── Route Handlers ───────────────────────────────────────────────────────────

router.get("/ipos", async (req, res) => {
  const { status, category, refresh, type: typeFilter } = req.query as Record<string, string>;
  const forceRefresh = refresh === "true";

  if (forceRefresh) {
    logger.info("GET /api/ipos: forced refresh — running full aggregator sync");
    ipoCache = null;
    try {
      await runAggregator();
    } catch (err) {
      logger.warn({ err }, "GET /api/ipos: aggregator run failed during forced refresh — continuing with DB data");
    }
  }

  const rows = await fetchIposFromDb(forceRefresh);
  const prices = await batchFetchPrices(rows.map((r) => r.id));

  let result = rows.map((row) => mapRowToIpo(row, prices.get(row.id) ?? null));
  if (status) {
    // Accept both "live" and "open" as the same status
    const normalised = status === "open" ? "live" : status;
    result = result.filter((i) => i.status === normalised);
  }
  if (category) {
    const cat = category.toLowerCase();
    result = result.filter((i) => i.category === cat);
  }
  if (typeFilter) result = result.filter((i) =>
    (i as { type?: string }).type?.toLowerCase() === typeFilter.toLowerCase()
  );

  logger.info({ total: result.length, forced: forceRefresh, typeFilter: typeFilter ?? "all" }, "GET /api/ipos: response sent");
  return res.json(result);
});

// ─── Health / Provider Status ─────────────────────────────────────────────────
// MUST be registered before /ipos/:id to avoid being swallowed by the param route

router.get("/ipos/debug", async (_req, res) => {
  const rows = await fetchIposFromDb(true);
  const summary = rows.map(r => ({
    id:            r.id,
    name:          r.name,
    type:          r.type,
    openDate:      r.openDate,
    closeDate:     r.closeDate,
    allotmentDate: r.allotmentDate,
    listingDate:   r.listingDate,
    storedStatus:  r.status,
    liveStatus:    computeLiveStatus(r.openDate, r.closeDate, r.listingDate),
    priceBand:     r.priceBand,
    lotSize:       r.lotSize,
    issueSize:     r.issueSize,
    gmp:           r.storedGmp,
    retail:        r.retail,
    qib:           r.qib,
    nii:           r.nii,
    total:         r.total,
  }));
  const byStatus = {
    upcoming: summary.filter(r => r.liveStatus === "upcoming").length,
    live:     summary.filter(r => r.liveStatus === "live").length,
    closed:   summary.filter(r => r.liveStatus === "closed").length,
    listed:   summary.filter(r => r.liveStatus === "listed").length,
  };
  const byType = {
    mainboard: summary.filter(r => r.type?.toLowerCase() === "mainboard").length,
    sme:       summary.filter(r => r.type?.toLowerCase() === "sme").length,
  };
  return res.json({ total: rows.length, byStatus, byType, ipos: summary });
});

router.get("/ipos/health", (_req, res) => {
  const sync      = getSyncStatus();
  const providers = getProviderHealth();
  const dbCount   = sync.dbCount;
  const anyOk     = providers.some((p) => p.status === "ok");

  let overallStatus: string;
  if (anyOk) {
    overallStatus = "live";
  } else if (!sync.finnhubConfigured && !providers.some(p => p.name.includes("IPO Watch") && p.status === "ok")) {
    overallStatus = "no_provider";
  } else if (dbCount > 0) {
    overallStatus = "db_last_known";
  } else {
    overallStatus = "degraded";
  }

  return res.json({
    status:             overallStatus,
    dbIpoCount:         dbCount,
    dbCounts: {
      mainboard: sync.dbCountMainboard,
      sme:       sync.dbCountSme,
      total:     sync.dbCount,
    },
    lastSync:           sync.lastRun?.toISOString() ?? null,
    providerUsed:       sync.lastProviderUsed ?? "none",
    allFailed:          sync.allProvidersFailed,
    finnhubConfigured:  sync.finnhubConfigured,
    action:             anyOk
      ? null
      : (sync.finnhubConfigured
          ? "All providers failed — DB retains last synced records"
          : "Set FINNHUB_TOKEN env var (free at https://finnhub.io) as a Finnhub fallback"),
    dataProviders:      providers.map((p) => ({
      name:        p.name,
      status:      p.status,
      lastAttempt: p.lastAttempt?.toISOString() ?? null,
      lastSuccess: p.lastSuccess?.toISOString() ?? null,
      lastError:   p.lastError,
      lastCount:   p.lastCount,
    })),
    providers:          providers.map((p) => ({
      name:        p.name,
      status:      p.status,
      lastAttempt: p.lastAttempt?.toISOString() ?? null,
      lastSuccess: p.lastSuccess?.toISOString() ?? null,
      lastError:   p.lastError,
      lastCount:   p.lastCount,
    })),
  });
});

router.get("/ipos/:id", async (req, res) => {
  const { id } = req.params;
  const rows = await fetchIposFromDb();
  const row = rows.find((r) => r.id === id);
  if (!row) return res.status(404).json({ error: "IPO not found" });

  const livePrice = YAHOO_SYMBOLS[id] ? await fetchYahooPrice(YAHOO_SYMBOLS[id]) : null;
  return res.json(mapRowToIpo(row, livePrice));
});

router.get("/news", async (req, res) => {
  const start = Date.now();
  const { refresh } = req.query as Record<string, string>;
  const articles = await getNews(refresh === "true");
  logger.info({ count: articles.length, forced: refresh === "true", durationMs: Date.now() - start }, "GET /api/news response");
  return res.json(articles);
});

router.get("/buybacks", async (req, res) => {
  const { status, refresh } = req.query as Record<string, string>;
  if (refresh === "true") {
    bbPriceCache.clear();
    for (const sym of Object.values(BUYBACK_SYMBOLS)) {
      priceCache.delete(sym);
    }
    logger.info({ symbols: Object.values(BUYBACK_SYMBOLS).length }, "Buyback price caches cleared (forced refresh — both bbPriceCache and shared priceCache)");
  }
  const results = await Promise.allSettled(
    BUYBACKS.map(async (bb) => {
      const sym = BUYBACK_SYMBOLS[bb.id];
      const price = sym ? await fetchBbPrice(sym) : null;
      return {
        ...bb,
        marketPrice: price?.price ?? bb.baseMarketPrice,
        premium: bb.offerPrice - (price?.price ?? bb.baseMarketPrice),
        premiumPercent: Math.round(((bb.offerPrice - (price?.price ?? bb.baseMarketPrice)) / (price?.price ?? bb.baseMarketPrice)) * 1000) / 10,
        lastUpdated: new Date().toISOString(),
        priceChange: price?.change ?? null,
        priceChangePercent: price?.changePercent ?? null,
      };
    })
  );

  let list = results
    .filter((r): r is PromiseFulfilledResult<(typeof BUYBACKS[0]) & { marketPrice: number; premium: number; premiumPercent: number; lastUpdated: string; priceChange: number | null; priceChangePercent: number | null }> => r.status === "fulfilled")
    .map((r) => r.value);

  if (status) list = list.filter((b) => b.status === status);
  return res.json(list);
});

export default router;
