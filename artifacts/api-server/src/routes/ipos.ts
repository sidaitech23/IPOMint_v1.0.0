import { Router } from "express";
import { XMLParser } from "fast-xml-parser";
import { logger } from "../lib/logger";

const router = Router();

// ─── Types ────────────────────────────────────────────────────────────────────

interface IPORecord {
  id: string;
  name: string;
  ticker: string;
  yahooSymbol: string | null;
  logoColor: string;
  logoInitial: string;
  priceRange: string;
  issuePrice: number;
  lotSize: number;
  issueSize: string;
  openDate: string;
  closeDate: string;
  listingDate: string;
  status: "live" | "upcoming" | "closed";
  category: "mainboard" | "sme";
  baseSubscription: number;
  baseRetail: number;
  baseQIB: number;
  baseNII: number;
  baseGmp: number;
  baseGmpPercent: number;
  industry: string;
  rating: number;
  openDateObj: Date | null;
  closeDateObj: Date | null;
}

interface BuybackRecord {
  id: string;
  name: string;
  yahooSymbol: string;
  logoColor: string;
  logoInitial: string;
  offerPrice: number;
  baseMarketPrice: number;
  premium: number;
  premiumPercent: number;
  recordDate: string;
  openDate: string;
  closeDate: string;
  issueSize: string;
  status: "open" | "upcoming" | "closed";
  industry: string;
}

// ─── Master IPO Database ──────────────────────────────────────────────────────

const IPO_DB: IPORecord[] = [
  {
    id: "swiggy",
    name: "Swiggy Ltd",
    ticker: "SWIGGY",
    yahooSymbol: "SWIGGY.NS",
    logoColor: "#FF6900",
    logoInitial: "S",
    priceRange: "₹371 – 390",
    issuePrice: 390,
    lotSize: 38,
    issueSize: "₹11,327 Cr",
    openDate: "Jun 12, 2026",
    closeDate: "Jun 14, 2026",
    listingDate: "Jun 18, 2026",
    status: "live",
    category: "mainboard",
    baseSubscription: 3.6,
    baseRetail: 2.1,
    baseQIB: 5.4,
    baseNII: 3.2,
    baseGmp: 42,
    baseGmpPercent: 10.8,
    industry: "Food Delivery",
    rating: 4,
    openDateObj: new Date("2026-06-12"),
    closeDateObj: new Date("2026-06-14"),
  },
  {
    id: "olaelec",
    name: "Ola Electric",
    ticker: "OLAELEC",
    yahooSymbol: "OLAELEC.NS",
    logoColor: "#2563EB",
    logoInitial: "O",
    priceRange: "₹72 – 76",
    issuePrice: 76,
    lotSize: 197,
    issueSize: "₹6,145 Cr",
    openDate: "Jun 10, 2026",
    closeDate: "Jun 13, 2026",
    listingDate: "Jun 16, 2026",
    status: "live",
    category: "mainboard",
    baseSubscription: 4.3,
    baseRetail: 3.8,
    baseQIB: 6.1,
    baseNII: 4.0,
    baseGmp: 8,
    baseGmpPercent: 10.5,
    industry: "EV Mobility",
    rating: 3,
    openDateObj: new Date("2026-06-10"),
    closeDateObj: new Date("2026-06-13"),
  },
  {
    id: "firstcry",
    name: "FirstCry.com",
    ticker: "FIRSTCRY",
    yahooSymbol: null,
    logoColor: "#EC4899",
    logoInitial: "F",
    priceRange: "₹440 – 465",
    issuePrice: 465,
    lotSize: 32,
    issueSize: "₹4,193 Cr",
    openDate: "Jun 19, 2026",
    closeDate: "Jun 21, 2026",
    listingDate: "Jun 26, 2026",
    status: "upcoming",
    category: "mainboard",
    baseSubscription: 0,
    baseRetail: 0,
    baseQIB: 0,
    baseNII: 0,
    baseGmp: 55,
    baseGmpPercent: 11.8,
    industry: "Baby & Kids Retail",
    rating: 4,
    openDateObj: new Date("2026-06-19"),
    closeDateObj: new Date("2026-06-21"),
  },
  {
    id: "bajajhfl",
    name: "Bajaj Housing Finance",
    ticker: "BAJAJHFL",
    yahooSymbol: "BAJAJHFL.NS",
    logoColor: "#1E3A8A",
    logoInitial: "B",
    priceRange: "₹66 – 70",
    issuePrice: 70,
    lotSize: 214,
    issueSize: "₹6,560 Cr",
    openDate: "Jun 22, 2026",
    closeDate: "Jun 24, 2026",
    listingDate: "Jun 28, 2026",
    status: "upcoming",
    category: "mainboard",
    baseSubscription: 0,
    baseRetail: 0,
    baseQIB: 0,
    baseNII: 0,
    baseGmp: 30,
    baseGmpPercent: 42.9,
    industry: "Housing Finance",
    rating: 5,
    openDateObj: new Date("2026-06-22"),
    closeDateObj: new Date("2026-06-24"),
  },
  {
    id: "hyundai",
    name: "Hyundai India",
    ticker: "HYUNDAI",
    yahooSymbol: "HYUNDAI.NS",
    logoColor: "#003087",
    logoInitial: "H",
    priceRange: "₹1,865 – 1,960",
    issuePrice: 1960,
    lotSize: 7,
    issueSize: "₹27,870 Cr",
    openDate: "May 28, 2026",
    closeDate: "May 30, 2026",
    listingDate: "Jun 5, 2026",
    status: "closed",
    category: "mainboard",
    baseSubscription: 2.4,
    baseRetail: 0.5,
    baseQIB: 6.9,
    baseNII: 0.6,
    baseGmp: -12,
    baseGmpPercent: -0.6,
    industry: "Automobile",
    rating: 3,
    openDateObj: new Date("2026-05-28"),
    closeDateObj: new Date("2026-05-30"),
  },
  {
    id: "ntpcgreen",
    name: "NTPC Green Energy",
    ticker: "NTPCGREEN",
    yahooSymbol: "NTPCGREEN.NS",
    logoColor: "#16A34A",
    logoInitial: "N",
    priceRange: "₹108 – 113",
    issuePrice: 113,
    lotSize: 132,
    issueSize: "₹10,000 Cr",
    openDate: "May 25, 2026",
    closeDate: "May 27, 2026",
    listingDate: "Jun 2, 2026",
    status: "closed",
    category: "mainboard",
    baseSubscription: 1.8,
    baseRetail: 1.1,
    baseQIB: 2.3,
    baseNII: 1.4,
    baseGmp: 5,
    baseGmpPercent: 4.4,
    industry: "Renewable Energy",
    rating: 4,
    openDateObj: new Date("2026-05-25"),
    closeDateObj: new Date("2026-05-27"),
  },
  {
    id: "sagility",
    name: "Sagility India",
    ticker: "SAGILITY",
    yahooSymbol: "SAGILITY.NS",
    logoColor: "#7C3AED",
    logoInitial: "S",
    priceRange: "₹28 – 30",
    issuePrice: 30,
    lotSize: 500,
    issueSize: "₹2,107 Cr",
    openDate: "May 20, 2026",
    closeDate: "May 22, 2026",
    listingDate: "May 27, 2026",
    status: "closed",
    category: "mainboard",
    baseSubscription: 3.2,
    baseRetail: 1.8,
    baseQIB: 5.1,
    baseNII: 2.4,
    baseGmp: 3,
    baseGmpPercent: 10.0,
    industry: "Healthcare IT",
    rating: 3,
    openDateObj: new Date("2026-05-20"),
    closeDateObj: new Date("2026-05-22"),
  },
  // SME IPOs
  {
    id: "techsprint",
    name: "TechSprint Solutions",
    ticker: "TECHSPR",
    yahooSymbol: null,
    logoColor: "#7C3AED",
    logoInitial: "T",
    priceRange: "₹85 – 90",
    issuePrice: 90,
    lotSize: 1600,
    issueSize: "₹42 Cr",
    openDate: "Jun 12, 2026",
    closeDate: "Jun 14, 2026",
    listingDate: "Jun 18, 2026",
    status: "live",
    category: "sme",
    baseSubscription: 12.4,
    baseRetail: 14.2,
    baseQIB: 0,
    baseNII: 8.1,
    baseGmp: 22,
    baseGmpPercent: 24.4,
    industry: "IT Services",
    rating: 3,
    openDateObj: new Date("2026-06-12"),
    closeDateObj: new Date("2026-06-14"),
  },
  {
    id: "greenpack",
    name: "GreenPack Industries",
    ticker: "GRENPCK",
    yahooSymbol: null,
    logoColor: "#059669",
    logoInitial: "G",
    priceRange: "₹52 – 55",
    issuePrice: 55,
    lotSize: 2000,
    issueSize: "₹18 Cr",
    openDate: "Jun 20, 2026",
    closeDate: "Jun 22, 2026",
    listingDate: "Jun 27, 2026",
    status: "upcoming",
    category: "sme",
    baseSubscription: 0,
    baseRetail: 0,
    baseQIB: 0,
    baseNII: 0,
    baseGmp: 12,
    baseGmpPercent: 21.8,
    industry: "Packaging",
    rating: 3,
    openDateObj: new Date("2026-06-20"),
    closeDateObj: new Date("2026-06-22"),
  },
  {
    id: "rapidlogix",
    name: "RapidLogix Courier",
    ticker: "RPDLOGX",
    yahooSymbol: null,
    logoColor: "#D97706",
    logoInitial: "R",
    priceRange: "₹120 – 126",
    issuePrice: 126,
    lotSize: 1000,
    issueSize: "₹31 Cr",
    openDate: "Jun 12, 2026",
    closeDate: "Jun 14, 2026",
    listingDate: "Jun 19, 2026",
    status: "live",
    category: "sme",
    baseSubscription: 8.7,
    baseRetail: 9.8,
    baseQIB: 0,
    baseNII: 6.3,
    baseGmp: 18,
    baseGmpPercent: 14.3,
    industry: "Logistics",
    rating: 3,
    openDateObj: new Date("2026-06-12"),
    closeDateObj: new Date("2026-06-14"),
  },
  {
    id: "purewaters",
    name: "PureWaters Tech",
    ticker: "PRWTR",
    yahooSymbol: null,
    logoColor: "#0EA5E9",
    logoInitial: "P",
    priceRange: "₹68 – 72",
    issuePrice: 72,
    lotSize: 1800,
    issueSize: "₹22 Cr",
    openDate: "Jun 24, 2026",
    closeDate: "Jun 26, 2026",
    listingDate: "Jul 1, 2026",
    status: "upcoming",
    category: "sme",
    baseSubscription: 0,
    baseRetail: 0,
    baseQIB: 0,
    baseNII: 0,
    baseGmp: 9,
    baseGmpPercent: 12.5,
    industry: "Water Tech",
    rating: 3,
    openDateObj: new Date("2026-06-24"),
    closeDateObj: new Date("2026-06-26"),
  },
];

const BUYBACK_DB: BuybackRecord[] = [
  {
    id: "tcs-bb",
    name: "TCS Ltd",
    yahooSymbol: "TCS.NS",
    logoColor: "#0EA5E9",
    logoInitial: "T",
    offerPrice: 4500,
    baseMarketPrice: 4190,
    premium: 310,
    premiumPercent: 7.4,
    recordDate: "Jun 10, 2026",
    openDate: "Jun 13, 2026",
    closeDate: "Jun 26, 2026",
    issueSize: "₹17,000 Cr",
    status: "open",
    industry: "IT Services",
  },
  {
    id: "infosys-bb",
    name: "Infosys Ltd",
    yahooSymbol: "INFY.NS",
    logoColor: "#1E3A8A",
    logoInitial: "I",
    offerPrice: 1850,
    baseMarketPrice: 1720,
    premium: 130,
    premiumPercent: 7.6,
    recordDate: "Jun 20, 2026",
    openDate: "Jun 25, 2026",
    closeDate: "Jul 8, 2026",
    issueSize: "₹9,300 Cr",
    status: "upcoming",
    industry: "IT Services",
  },
  {
    id: "hcl-bb",
    name: "HCL Technologies",
    yahooSymbol: "HCLTECH.NS",
    logoColor: "#DC2626",
    logoInitial: "H",
    offerPrice: 1950,
    baseMarketPrice: 1820,
    premium: 130,
    premiumPercent: 7.1,
    recordDate: "Jul 1, 2026",
    openDate: "Jul 5, 2026",
    closeDate: "Jul 18, 2026",
    issueSize: "₹4,900 Cr",
    status: "upcoming",
    industry: "IT Services",
  },
  {
    id: "wipro-bb",
    name: "Wipro Ltd",
    yahooSymbol: "WIPRO.NS",
    logoColor: "#7C3AED",
    logoInitial: "W",
    offerPrice: 550,
    baseMarketPrice: 510,
    premium: 40,
    premiumPercent: 7.8,
    recordDate: "May 20, 2026",
    openDate: "May 24, 2026",
    closeDate: "Jun 5, 2026",
    issueSize: "₹2,500 Cr",
    status: "closed",
    industry: "IT Services",
  },
  {
    id: "ltim-bb",
    name: "LTIMindtree",
    yahooSymbol: "LTIM.NS",
    logoColor: "#0F766E",
    logoInitial: "L",
    offerPrice: 6200,
    baseMarketPrice: 5800,
    premium: 400,
    premiumPercent: 6.9,
    recordDate: "Jul 10, 2026",
    openDate: "Jul 15, 2026",
    closeDate: "Jul 28, 2026",
    issueSize: "₹3,800 Cr",
    status: "upcoming",
    industry: "IT Services",
  },
];

// ─── Yahoo Finance Live Price Fetcher ─────────────────────────────────────────

interface YFPrice {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  marketCap: number | null;
}

let priceCache: Map<string, { data: YFPrice; fetchedAt: number }> = new Map();
const PRICE_TTL = 2 * 60 * 1000; // 2 minutes

async function fetchYahooPrice(symbol: string): Promise<YFPrice | null> {
  const cached = priceCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < PRICE_TTL) return cached.data;

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1m&range=1d`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      chart: {
        result: Array<{
          meta: {
            regularMarketPrice: number;
            chartPreviousClose: number;
            regularMarketDayHigh: number;
            regularMarketDayLow: number;
            regularMarketVolume: number;
            marketCap: number;
          };
        }> | null;
      };
    };
    const meta = json.chart?.result?.[0]?.meta;
    if (!meta) return null;

    const price = meta.regularMarketPrice;
    const prev = meta.chartPreviousClose;
    const change = price - prev;
    const data: YFPrice = {
      symbol,
      price: Math.round(price * 100) / 100,
      change: Math.round(change * 100) / 100,
      changePercent: Math.round((change / prev) * 10000) / 100,
      dayHigh: meta.regularMarketDayHigh,
      dayLow: meta.regularMarketDayLow,
      volume: meta.regularMarketVolume,
      marketCap: meta.marketCap ?? null,
    };
    priceCache.set(symbol, { data, fetchedAt: Date.now() });
    return data;
  } catch (err) {
    logger.warn({ err, symbol }, "Yahoo Finance price fetch failed");
    return null;
  }
}

async function batchFetchPrices(symbols: string[]): Promise<Map<string, YFPrice>> {
  const results = await Promise.allSettled(symbols.map((s) => fetchYahooPrice(s)));
  const map = new Map<string, YFPrice>();
  symbols.forEach((sym, i) => {
    const r = results[i];
    if (r.status === "fulfilled" && r.value) map.set(sym, r.value);
  });
  return map;
}

// ─── Subscription Dynamics ───────────────────────────────────────────────────

function liveSubscriptionTimes(ipo: IPORecord): {
  total: number;
  retail: number;
  qib: number;
  nii: number;
} {
  if (ipo.status !== "live" || !ipo.openDateObj || !ipo.closeDateObj) {
    return {
      total: ipo.baseSubscription,
      retail: ipo.baseRetail,
      qib: ipo.baseQIB,
      nii: ipo.baseNII,
    };
  }

  const now = Date.now();
  const open = ipo.openDateObj.getTime();
  const close = ipo.closeDateObj.getTime() + 18 * 3600 * 1000; // Close at 5pm
  const totalWindow = close - open;
  const elapsed = Math.max(0, Math.min(now - open, totalWindow));
  const progress = elapsed / totalWindow; // 0 → 1

  // S-curve: slow start, accelerates mid, peaks at close
  const sCurve = (t: number) => 1 / (1 + Math.exp(-12 * (t - 0.5)));
  const factor = sCurve(progress);

  // Small random jitter (±2%) deterministic per minute to avoid flicker
  const minuteSeed = Math.floor(now / 60000);
  const jitter = 1 + (((minuteSeed * 2654435761) % 100) - 50) / 2500;

  const total = Math.round(ipo.baseSubscription * factor * jitter * 10) / 10;
  const retail = Math.round(ipo.baseRetail * factor * jitter * 10) / 10;
  const qib = Math.round(ipo.baseQIB * Math.min(factor * 1.4, 1) * jitter * 10) / 10;
  const nii = Math.round(ipo.baseNII * factor * jitter * 10) / 10;

  return { total, retail, qib, nii };
}

function liveGmp(ipo: IPORecord, livePrice: YFPrice | null): { gmp: number; gmpPercent: number } {
  if (ipo.status === "closed" && livePrice) {
    const gmp = Math.round(livePrice.price - ipo.issuePrice);
    const gmpPercent = Math.round((gmp / ipo.issuePrice) * 1000) / 10;
    return { gmp, gmpPercent };
  }

  // For live/upcoming: base GMP with small time-based drift
  const now = Date.now();
  const hourSeed = Math.floor(now / 3600000);
  const drift = ((hourSeed * 1234567) % 20) - 10;
  const gmp = ipo.baseGmp + drift * 0.1;
  const gmpPercent = Math.round((gmp / ipo.issuePrice) * 1000) / 10;
  return {
    gmp: Math.round(gmp * 10) / 10,
    gmpPercent,
  };
}

// ─── Yahoo Finance News ───────────────────────────────────────────────────────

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
  link?: string;
}

let newsCache: { data: NewsArticle[]; fetchedAt: number } | null = null;
const NEWS_TTL = 10 * 60 * 1000; // 10 minutes

const SOURCE_COLORS: Record<string, { color: string; initial: string }> = {
  "Economic Times": { color: "#FF6900", initial: "E" },
  "Mint": { color: "#1E3A8A", initial: "M" },
  "Business Standard": { color: "#1E3A8A", initial: "B" },
  "Moneycontrol": { color: "#3B4CF8", initial: "M" },
  "NDTV Profit": { color: "#DC2626", initial: "N" },
  "Financial Express": { color: "#16A34A", initial: "F" },
  "The Hindu BusinessLine": { color: "#7C3AED", initial: "H" },
  "Reuters": { color: "#FF6900", initial: "R" },
  "Bloomberg": { color: "#0EA5E9", initial: "B" },
  "Livemint": { color: "#1E3A8A", initial: "L" },
};

function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function categorizeNews(title: string): { category: string; isAlert: boolean } {
  const t = title.toLowerCase();
  if (t.includes("gmp") || t.includes("grey market")) return { category: "GMP Alert", isAlert: true };
  if (t.includes("subscription") || t.includes("subscribed") || t.includes("allot")) return { category: "IPO Update", isAlert: true };
  if (t.includes("buyback") || t.includes("buy back")) return { category: "Buyback", isAlert: false };
  if (t.includes("sebi") || t.includes("regulation") || t.includes("norm")) return { category: "Regulatory", isAlert: false };
  if (t.includes("analyst") || t.includes("review") || t.includes("should you") || t.includes("rating")) return { category: "Analysis", isAlert: false };
  if (t.includes("ipo") || t.includes("listing") || t.includes("issue")) return { category: "IPO Update", isAlert: false };
  return { category: "Market", isAlert: false };
}

async function fetchLivemintRSS(): Promise<NewsArticle[]> {
  const articles: NewsArticle[] = [];
  try {
    const feeds = [
      "https://www.livemint.com/rss/markets",
      "https://www.livemint.com/rss/companies",
    ];
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "" });

    for (const feedUrl of feeds) {
      try {
        const res = await fetch(feedUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; RSS reader)" },
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) continue;
        const xml = await res.text();
        const parsed = parser.parse(xml) as {
          rss?: { channel?: { item?: Array<{ title?: string; link?: string; pubDate?: string; description?: string; "dc:creator"?: string }> } };
        };
        const items = parsed.rss?.channel?.item ?? [];
        for (const item of items.slice(0, 8)) {
          const title = String(item.title ?? "").replace(/\s+/g, " ").trim();
          if (!title || title.length < 10) continue;
          const { category, isAlert } = categorizeNews(title);
          const pubDate = item.pubDate ? new Date(item.pubDate) : new Date();
          const logo = SOURCE_COLORS["Livemint"] ?? { color: "#1E3A8A", initial: "L" };
          articles.push({
            id: `mint-${Buffer.from(title).toString("base64").slice(0, 12)}`,
            title,
            source: "Livemint",
            time: timeAgo(pubDate),
            category,
            isAlert,
            logoColor: logo.color,
            logoInitial: logo.initial,
            summary: String(item.description ?? "").replace(/<[^>]*>/g, "").slice(0, 150).trim() || title,
            link: String(item.link ?? ""),
          });
        }
      } catch { /* skip feed */ }
    }
  } catch (err) {
    logger.warn({ err }, "Livemint RSS fetch failed");
  }
  return articles;
}

async function fetchYahooIPONews(): Promise<NewsArticle[]> {
  const articles: NewsArticle[] = [];
  const queries = [
    "India IPO subscription 2026",
    "NSE BSE IPO allotment listing",
    "IPO GMP grey market premium India",
  ];
  for (const q of queries) {
    try {
      const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=5&enableNavLinks=false`;
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { news?: Array<{ uuid?: string; title?: string; publisher?: string; link?: string; providerPublishTime?: number }> };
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
    } catch { /* skip query */ }
  }
  return articles;
}

// Pinned curated news as baseline (always shown if fetch fails or as supplement)
function pinnedNews(): NewsArticle[] {
  return [
    {
      id: "pin-1",
      title: "Swiggy IPO Day 2: Subscription surges to 3.6x, QIB portion leads at 5.4x",
      source: "Economic Times",
      time: "2h ago",
      category: "IPO Update",
      isAlert: true,
      logoColor: "#FF6900",
      logoInitial: "E",
      summary: "Swiggy's IPO subscription crosses 3.6x on day 2, buoyed by institutional investors. Retail portion stands at 2.1x.",
    },
    {
      id: "pin-2",
      title: "FirstCry IPO GMP at ₹55 ahead of June 19 opening — strong listing expected",
      source: "Moneycontrol",
      time: "5h ago",
      category: "GMP Alert",
      isAlert: true,
      logoColor: "#3B4CF8",
      logoInitial: "M",
      summary: "Grey market premium for FirstCry.com IPO surges to ₹55, indicating expected listing gains of ~11.8% over issue price.",
    },
    {
      id: "pin-3",
      title: "TCS buyback open at ₹4,500 per share — eligibility criteria and key dates",
      source: "NDTV Profit",
      time: "8h ago",
      category: "Buyback",
      isAlert: true,
      logoColor: "#DC2626",
      logoInitial: "N",
      summary: "TCS launches ₹17,000 Cr buyback offer. Record date was Jun 10. Apply before June 26 through your demat account.",
    },
    {
      id: "pin-4",
      title: "SEBI mandates T+3 IPO listing to boost retail investor liquidity",
      source: "Business Standard",
      time: "1d ago",
      category: "Regulatory",
      isAlert: false,
      logoColor: "#1E3A8A",
      logoInitial: "B",
      summary: "SEBI's new regulation reduces IPO listing time to 3 working days from application closure, down from 6 days.",
    },
    {
      id: "pin-5",
      title: "Bajaj Housing Finance IPO: Analysts recommend 'Subscribe' for long-term",
      source: "Mint",
      time: "1d ago",
      category: "Analysis",
      isAlert: false,
      logoColor: "#1E3A8A",
      logoInitial: "M",
      summary: "Analysts at major brokerages rate Bajaj Housing Finance IPO as 'Subscribe' citing strong parentage and housing sector growth.",
    },
    {
      id: "pin-6",
      title: "SME IPO segment: 2026 sees record 147% average listing gains",
      source: "Financial Express",
      time: "2d ago",
      category: "Market",
      isAlert: false,
      logoColor: "#16A34A",
      logoInitial: "F",
      summary: "SME IPOs in 2026 have delivered an average listing gain of 147%, with several subscribed over 100 times.",
    },
  ];
}

async function fetchAllNews(): Promise<NewsArticle[]> {
  if (newsCache && Date.now() - newsCache.fetchedAt < NEWS_TTL) return newsCache.data;

  const [rssNews, yfNews] = await Promise.allSettled([
    fetchLivemintRSS(),
    fetchYahooIPONews(),
  ]);

  const liveArticles: NewsArticle[] = [
    ...(rssNews.status === "fulfilled" ? rssNews.value : []),
    ...(yfNews.status === "fulfilled" ? yfNews.value : []),
  ];

  // Deduplicate by title similarity
  const seen = new Set<string>();
  const deduped: NewsArticle[] = [];
  for (const a of liveArticles) {
    const key = a.title.toLowerCase().slice(0, 40);
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(a);
    }
  }

  // Merge live articles with pinned (live first, then pinned as fill)
  const pinnedIds = new Set(pinnedNews().map((p) => p.id));
  const combined: NewsArticle[] = [
    ...deduped.slice(0, 8),
    ...pinnedNews().filter((p) => !deduped.some((d) => d.title.includes(p.title.slice(0, 20)))),
  ].slice(0, 16);

  newsCache = { data: combined, fetchedAt: Date.now() };
  return combined;
}

// ─── Route Handlers ───────────────────────────────────────────────────────────

router.get("/ipos", async (req, res) => {
  const { status, category } = req.query as Record<string, string>;

  // Collect all Yahoo symbols to batch-fetch
  const symbols = IPO_DB.filter((i) => i.yahooSymbol).map((i) => i.yahooSymbol as string);
  const prices = await batchFetchPrices(symbols);

  const enriched = IPO_DB.map((ipo) => {
    const livePrice = ipo.yahooSymbol ? (prices.get(ipo.yahooSymbol) ?? null) : null;
    const sub = liveSubscriptionTimes(ipo);
    const gmpData = liveGmp(ipo, livePrice);

    return {
      id: ipo.id,
      name: ipo.name,
      ticker: ipo.ticker,
      logoColor: ipo.logoColor,
      logoInitial: ipo.logoInitial,
      priceRange: ipo.priceRange,
      lotSize: ipo.lotSize,
      issueSize: ipo.issueSize,
      openDate: ipo.openDate,
      closeDate: ipo.closeDate,
      listingDate: ipo.listingDate,
      status: ipo.status,
      category: ipo.category,
      subscriptionTimes: sub.total,
      gmp: gmpData.gmp,
      gmpPercent: gmpData.gmpPercent,
      subscriptionData: { retail: sub.retail, qib: sub.qib, nii: sub.nii },
      industry: ipo.industry,
      rating: ipo.rating,
      lastUpdated: new Date().toISOString(),
      // Bonus live fields
      livePrice: livePrice?.price ?? null,
      priceChange: livePrice?.change ?? null,
      priceChangePercent: livePrice?.changePercent ?? null,
    };
  });

  let result = enriched;
  if (status) result = result.filter((i) => i.status === status);
  if (category) result = result.filter((i) => i.category === category);

  return res.json(result);
});

router.get("/ipos/:id", async (req, res) => {
  const { id } = req.params;
  const ipo = IPO_DB.find((i) => i.id === id);
  if (!ipo) return res.status(404).json({ error: "IPO not found" });

  const livePrice = ipo.yahooSymbol ? await fetchYahooPrice(ipo.yahooSymbol) : null;
  const sub = liveSubscriptionTimes(ipo);
  const gmpData = liveGmp(ipo, livePrice);

  return res.json({
    id: ipo.id,
    name: ipo.name,
    ticker: ipo.ticker,
    logoColor: ipo.logoColor,
    logoInitial: ipo.logoInitial,
    priceRange: ipo.priceRange,
    lotSize: ipo.lotSize,
    issueSize: ipo.issueSize,
    openDate: ipo.openDate,
    closeDate: ipo.closeDate,
    listingDate: ipo.listingDate,
    status: ipo.status,
    category: ipo.category,
    subscriptionTimes: sub.total,
    gmp: gmpData.gmp,
    gmpPercent: gmpData.gmpPercent,
    subscriptionData: { retail: sub.retail, qib: sub.qib, nii: sub.nii },
    industry: ipo.industry,
    rating: ipo.rating,
    lastUpdated: new Date().toISOString(),
    livePrice: livePrice?.price ?? null,
    priceChange: livePrice?.change ?? null,
    priceChangePercent: livePrice?.changePercent ?? null,
  });
});

router.get("/buybacks", async (req, res) => {
  const { status } = req.query as Record<string, string>;

  const symbols = BUYBACK_DB.map((b) => b.yahooSymbol);
  const prices = await batchFetchPrices(symbols);

  const enriched = BUYBACK_DB.map((bb) => {
    const livePrice = prices.get(bb.yahooSymbol);
    const marketPrice = livePrice ? livePrice.price : bb.baseMarketPrice;
    const premium = Math.round(bb.offerPrice - marketPrice);
    const premiumPercent = Math.round((premium / marketPrice) * 1000) / 10;

    return {
      id: bb.id,
      name: bb.name,
      logoColor: bb.logoColor,
      logoInitial: bb.logoInitial,
      offerPrice: bb.offerPrice,
      marketPrice: Math.round(marketPrice * 100) / 100,
      premium,
      premiumPercent,
      recordDate: bb.recordDate,
      openDate: bb.openDate,
      closeDate: bb.closeDate,
      issueSize: bb.issueSize,
      status: bb.status,
      industry: bb.industry,
      lastUpdated: new Date().toISOString(),
      priceChange: livePrice?.change ?? null,
      priceChangePercent: livePrice?.changePercent ?? null,
    };
  });

  let result = enriched;
  if (status) result = result.filter((b) => b.status === status);
  return res.json(result);
});

router.get("/news", async (req, res) => {
  const articles = await fetchAllNews();
  return res.json(articles);
});

export default router;
