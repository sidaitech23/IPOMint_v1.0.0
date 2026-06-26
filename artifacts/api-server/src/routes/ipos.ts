import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable, listingsTable } from "@workspace/db";
import { logger } from "../lib/logger";

const router = Router();

// ─── Types ────────────────────────────────────────────────────────────────────

interface YFPrice {
  price: number;
  change: number;
  changePercent: number;
}

interface NewsArticle {
  id: string;
  title: string;
  source: string;
  time: string;
  category: string;
  isAlert: boolean;
  logoColor: string;
  logoInitial: string;
  summary: string;
  link: string;
}

// ─── Date Helpers ─────────────────────────────────────────────────────────────

const MONTH_MAP: Record<string, number> = {
  jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11,
  january:0,february:1,march:2,april:3,june:5,july:6,august:7,
  september:8,october:9,november:10,december:11,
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

function timeAgo(d: Date): string {
  const secs = Math.floor((Date.now() - d.getTime()) / 1000);
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  if (secs < 604800) return `${Math.floor(secs / 86400)}d ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

// ─── Source Colors ────────────────────────────────────────────────────────────

const SOURCE_COLORS: Record<string, { color: string; initial: string }> = {
  "NSE India":   { color: "#003087", initial: "N" },
  "BSE India":   { color: "#DC2626", initial: "B" },
  "Economic Times": { color: "#FF6900", initial: "E" },
  "Moneycontrol":  { color: "#3B4CF8", initial: "M" },
  "Mint":          { color: "#1E3A8A", initial: "M" },
  "Reuters":       { color: "#FF8000", initial: "R" },
  "Business Standard": { color: "#1E3A8A", initial: "B" },
};

function categorizeNews(title: string): { category: string; isAlert: boolean } {
  const t = title.toLowerCase();
  if (t.includes("gmp") || t.includes("grey market")) return { category: "GMP Alert", isAlert: true };
  if (t.includes("allot")) return { category: "Allotment", isAlert: true };
  if (t.includes("subscri")) return { category: "Subscription", isAlert: false };
  if (t.includes("list")) return { category: "Listing", isAlert: false };
  if (t.includes("analyst") || t.includes("review") || t.includes("rating")) return { category: "Analysis", isAlert: false };
  if (t.includes("ipo") || t.includes("issue")) return { category: "IPO Update", isAlert: false };
  return { category: "Market", isAlert: false };
}

// ─── Yahoo Finance — Live Prices ──────────────────────────────────────────────

const YAHOO_SYMBOLS: Record<string, string> = {
  "pine-labs": "PINELABS.NS",
  "groww": "GROWW.NS",
  "meesho": "MEESHO.NS",
  "swiggy": "SWIGGY.NS",
  "hyundai": "HYUNDAI.NS",
  "waaree": "WAAREEENER.NS",
  "bajajhfl": "BAJAJHFL.NS",
  "sagility": "SAGILITY.NS",
  "ntpcgreen": "NTPCGREEN.NS",
  "ixigo": "IXIGO.NS",
  "emcure": "EMCURE.NS",
  "awfis": "AWFIS.NS",
  "tata-capital": "TATACAP.NS",
};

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

// ─── Yahoo Finance — News ─────────────────────────────────────────────────────

let newsCache: { data: NewsArticle[]; fetchedAt: number } | null = null;
const NEWS_TTL = 120 * 1000;

async function fetchYahooNews(): Promise<NewsArticle[]> {
  const articles: NewsArticle[] = [];
  const queries = [
    "India IPO NSE BSE 2026 subscription",
    "IPO listing GMP allotment India",
    "NSE BSE IPO upcoming mainboard SME",
  ];
  for (const q of queries) {
    try {
      const res = await fetch(
        `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=5&enableNavLinks=false`,
        {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
          signal: AbortSignal.timeout(6000),
        }
      );
      if (!res.ok) continue;
      const json = await res.json() as { news?: Array<{ uuid?: string; title?: string; publisher?: string; link?: string; providerPublishTime?: number }> };
      for (const n of json.news ?? []) {
        const title = String(n.title ?? "").trim();
        if (!title) continue;
        const { category, isAlert } = categorizeNews(title);
        const pub = n.providerPublishTime ? new Date(n.providerPublishTime * 1000) : new Date();
        const publisher = String(n.publisher ?? "Reuters");
        const logo = SOURCE_COLORS[publisher] ?? { color: "#6B7280", initial: publisher.charAt(0).toUpperCase() };
        articles.push({
          id: `yf-${n.uuid ?? Math.random().toString(36).slice(2)}`,
          title,
          source: publisher,
          time: timeAgo(pub),
          category,
          isAlert,
          logoColor: logo.color,
          logoInitial: logo.initial,
          summary: title,
          link: String(n.link ?? ""),
        });
      }
    } catch { /* skip */ }
  }
  return articles;
}

export async function fetchAllNews(forceRefresh = false): Promise<NewsArticle[]> {
  if (!forceRefresh && newsCache && Date.now() - newsCache.fetchedAt < NEWS_TTL) {
    return newsCache.data;
  }
  const live = await fetchYahooNews();
  const seen = new Set<string>();
  const deduped: NewsArticle[] = [];
  for (const a of live) {
    const key = a.title.toLowerCase().slice(0, 40);
    if (!seen.has(key)) { seen.add(key); deduped.push(a); }
  }
  const result = deduped.slice(0, 20);
  newsCache = { data: result, fetchedAt: Date.now() };
  logger.info({ count: result.length, forced: forceRefresh }, "News cache refreshed");
  return result;
}

// ─── Cache Invalidation (called by aggregator via index.ts) ───────────────────

export function clearIpoCache(): void {
  ipoCache = null;
  logger.info("IPO cache cleared");
}

export function clearNewsCache(): void {
  newsCache = null;
  logger.info("News cache cleared");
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
    logoColor: row.logoColor ?? "#16A34A",
    logoInitial: row.logoInitial ?? row.name.charAt(0).toUpperCase(),
    priceRange: row.priceBand ?? "TBA",
    lotSize: row.lotSize ?? 0,
    issueSize: row.issueSize ?? "TBA",
    openDate: row.openDate ?? "TBA",
    closeDate: row.closeDate ?? "TBA",
    allotmentDate: row.allotmentDate ?? "TBA",
    listingDate: row.listingDate ?? "TBA",
    status: row.status as "upcoming" | "live" | "closed" | "listed",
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
  const { status, category, refresh } = req.query as Record<string, string>;
  const forceRefresh = refresh === "true";
  const rows = await fetchIposFromDb(forceRefresh);
  const prices = await batchFetchPrices(rows.map((r) => r.id));

  let result = rows.map((row) => mapRowToIpo(row, prices.get(row.id) ?? null));
  if (status) result = result.filter((i) => i.status === status);
  if (category) result = result.filter((i) => i.category === category);

  return res.json(result);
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
  const { refresh } = req.query as Record<string, string>;
  const articles = await fetchAllNews(refresh === "true");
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
