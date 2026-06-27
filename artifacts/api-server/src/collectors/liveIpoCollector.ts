/**
 * liveIpoCollector.ts
 *
 * Production-grade live Indian IPO data pipeline.
 *
 * Provider priority:
 *   1. Finnhub  — global financial data API; works from any cloud server;
 *                 free tier (60 calls/min); requires FINNHUB_TOKEN env var
 *   2. Groww    — consumer app internal API; often blocked from datacenter IPs
 *   3. Yahoo Finance IPO calendar — occasionally returns Indian IPOs
 *   4. NSE Archives CSV — static file; often 404 or blocked
 *   5. Moneycontrol — blocked from most cloud IPs
 *
 * Why Finnhub is the only reliable cloud-server-compatible option:
 *   NSE, BSE, Chittorgarh, Groww, Moneycontrol all use Cloudflare or custom
 *   bot-protection that checks TLS fingerprint + IP reputation and returns
 *   403/404/redirect for datacenter IPs. Finnhub is a proper REST API with
 *   no bot-protection — it's designed to be called from servers.
 *
 * To activate live data: set the FINNHUB_TOKEN environment variable.
 *   Sign up free at https://finnhub.io (no credit card required).
 *   Free tier: 60 API calls/minute — sufficient for 5-min polling.
 *
 * Fields from Finnhub: company name, symbol, exchange, IPO date, price range,
 *   total issue size (₹ Cr), status (upcoming/live/closed/listed).
 * Fields NOT available from any cloud-compatible free API: lot size, close date,
 *   listing date, GMP, subscription (retail/QIB/NII).
 */

import { logger } from "../lib/logger";
import { collectIpoWatch } from "./ipowatchCollector";
import { collectIpoSmart } from "./iposmartCollector";

// ─── Shared output type ───────────────────────────────────────────────────────

export interface LiveIpo {
  id: string;
  name: string;
  symbol: string;
  type: "Mainboard" | "SME";
  exchange: "NSE" | "BSE";
  priceBand: string;
  lotSize: number;
  issueSize: string;
  openDate: string;
  closeDate: string;
  allotmentDate: string;
  listingDate: string;
  status: "upcoming" | "live" | "closed" | "listed";
  logoColor: string;
  logoInitial: string;
  industry: string;
  rating: number;
  retail: number;
  qib: number;
  nii: number;
  total: number;
  gmp: number;
  gmpPercent: number;
}

// ─── Provider health tracking ─────────────────────────────────────────────────

export type ProviderStatus = "unknown" | "ok" | "blocked" | "error" | "empty" | "unconfigured";

export interface ProviderHealth {
  name: string;
  status: ProviderStatus;
  lastAttempt: Date | null;
  lastSuccess: Date | null;
  lastError: string | null;
  lastCount: number;
}

const health: Record<string, ProviderHealth> = {
  ipowatch:      { name: "IPO Watch (primary)",  status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  iposmart:      { name: "IPO Smart (SME)",       status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  finnhub:       { name: "Finnhub",              status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  groww:         { name: "Groww",                status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  yahooCalendar: { name: "Yahoo Finance",        status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  nseArchives:   { name: "NSE Archives CSV",     status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  moneycontrol:  { name: "Moneycontrol",         status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
};

export function getProviderHealth(): ProviderHealth[] {
  return Object.values(health);
}

function markOk(key: string, count: number): void {
  health[key].status = count > 0 ? "ok" : "empty";
  health[key].lastAttempt = new Date();
  if (count > 0) health[key].lastSuccess = new Date();
  health[key].lastCount = count;
}

function markFail(key: string, err: unknown, status: ProviderStatus = "error"): void {
  health[key].status = status;
  health[key].lastAttempt = new Date();
  health[key].lastError = err instanceof Error ? err.message : String(err);
}

// ─── Shared utilities ─────────────────────────────────────────────────────────

const LOGO_COLORS = [
  "#0EA5E9","#8B5CF6","#EC4899","#F59E0B","#16A34A",
  "#DC2626","#1E3A8A","#0F766E","#7C3AED","#EF4444",
];

const MONTH_MAP: Record<string, number> = {
  jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11,
  january:0,february:1,march:2,april:3,june:5,july:6,august:7,
  september:8,october:9,november:10,december:11,
};

function toDisplayDate(input: string | number | null | undefined): string {
  if (!input) return "TBA";
  let d: Date;
  if (typeof input === "number") {
    d = new Date(input > 1e10 ? input : input * 1000);
  } else {
    const s = String(input).trim();
    if (!s || s === "TBA" || s === "-" || s === "—") return "TBA";
    if (/^[A-Za-z]{3}\s+\d{1,2},?\s+\d{4}$/.test(s)) return s;
    d = new Date(s);
  }
  if (isNaN(d.getTime())) return String(input);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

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

function makeId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28);
}

function assignLogo(name: string, idx: number): { logoColor: string; logoInitial: string } {
  return {
    logoColor:   LOGO_COLORS[idx % LOGO_COLORS.length],
    logoInitial: name.charAt(0).toUpperCase(),
  };
}

const BASE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  "Cache-Control": "no-cache",
};

// ─── Provider 1: Finnhub ──────────────────────────────────────────────────────
//
// Finnhub is the ONLY free, production-compatible provider that works from any
// cloud server (Replit, Render, Railway, VPS). All other Indian IPO sources
// block datacenter IPs via Cloudflare/bot-protection.
//
// Sign up free at https://finnhub.io — then set FINNHUB_TOKEN env var.

interface FinnhubItem {
  date?: string;             // "2026-06-11" — IPO open date
  exchange?: string;         // "NSE", "BSE", "National Stock Exchange"
  name?: string;             // "Ather Energy Ltd"
  numberOfShares?: number;
  price?: string;            // "304.00-321.00" or "321.00" or "0"
  shares?: number;
  status?: string;           // "expected" | "priced" | "traded"
  symbol?: string;           // "ATHER.NS", "MARKEL.BO"
  totalSharesValue?: number; // total issue size in base currency (INR)
}

interface FinnhubResponse {
  ipoCalendar?: FinnhubItem[];
}

function parseFinnhubPrice(price: string | undefined): string {
  if (!price || price === "0" || price === "0.00") return "TBA";
  const trimmed = price.trim();
  if (trimmed.includes("-")) {
    const parts = trimmed.split("-").map(p => parseFloat(p.trim())).filter(n => !isNaN(n) && n > 0);
    if (parts.length >= 2) return `₹${Math.round(parts[0])} – ${Math.round(parts[1])}`;
    if (parts.length === 1) return `₹${Math.round(parts[0])}`;
  }
  const single = parseFloat(trimmed);
  return single > 0 ? `₹${Math.round(single)}` : "TBA";
}

function mapFinnhubStatus(finnhubStatus: string | undefined, ipoDateStr: string | undefined): "upcoming" | "live" | "closed" | "listed" {
  const todayStr = new Date().toISOString().slice(0, 10);
  if (finnhubStatus === "traded") return "listed";
  if (finnhubStatus === "priced") {
    if (ipoDateStr && ipoDateStr <= todayStr) return "closed";
    return "upcoming";
  }
  // "expected" — determine from date
  if (!ipoDateStr) return "upcoming";
  if (ipoDateStr > todayStr) return "upcoming";
  if (ipoDateStr === todayStr) return "live";
  return "closed"; // date passed but not yet priced/traded in Finnhub
}

function isIndianExchange(item: FinnhubItem): boolean {
  const ex  = (item.exchange ?? "").toUpperCase();
  const sym = (item.symbol   ?? "").toUpperCase();
  return (
    ex.includes("NSE") || ex.includes("BSE") ||
    ex.includes("BOMBAY") || ex.includes("NATIONAL") || ex.includes("INDIA") ||
    sym.endsWith(".NS") || sym.endsWith(".BO")
  );
}

async function fetchFinnhub(): Promise<LiveIpo[]> {
  const token = process.env["FINNHUB_TOKEN"]?.trim();
  if (!token) {
    logger.warn(
      "liveIpoCollector [Finnhub]: FINNHUB_TOKEN not set — provider skipped. " +
      "Get a free token at https://finnhub.io and set FINNHUB_TOKEN env var.",
    );
    markFail("finnhub", "FINNHUB_TOKEN env var not set", "unconfigured");
    return [];
  }

  const start = Date.now();
  logger.info("liveIpoCollector [Finnhub]: fetching IPO calendar");

  // Fetch a rolling window: 6 months back (to include recently listed) to
  // 12 months forward (to include all upcoming).
  const now  = new Date();
  const from = new Date(now); from.setMonth(from.getMonth() - 6);
  const to   = new Date(now); to.setMonth(to.getMonth() + 12);
  const fmt  = (d: Date) => d.toISOString().slice(0, 10);

  const url = `https://finnhub.io/api/v1/calendar/ipo?from=${fmt(from)}&to=${fmt(to)}&token=${token}`;

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": "IPOMint/1.0", "Accept": "application/json" },
      signal: AbortSignal.timeout(12000),
    });
  } catch (err) {
    markFail("finnhub", err);
    logger.warn({ err }, "liveIpoCollector [Finnhub]: network error");
    return [];
  }

  if (res.status === 401 || res.status === 403) {
    markFail("finnhub", `HTTP ${res.status} — invalid or expired FINNHUB_TOKEN`, "error");
    logger.warn({ status: res.status }, "liveIpoCollector [Finnhub]: authentication failed — check your FINNHUB_TOKEN");
    return [];
  }
  if (!res.ok) {
    markFail("finnhub", `HTTP ${res.status}`, "error");
    logger.warn({ status: res.status }, "liveIpoCollector [Finnhub]: non-200 response");
    return [];
  }

  let json: FinnhubResponse;
  try {
    json = await res.json() as FinnhubResponse;
  } catch (err) {
    markFail("finnhub", "invalid JSON response");
    return [];
  }

  const allItems  = json.ipoCalendar ?? [];
  const indian    = allItems.filter(isIndianExchange);
  const durationMs = Date.now() - start;

  logger.info(
    { total: allItems.length, indian: indian.length, durationMs },
    "liveIpoCollector [Finnhub]: IPO calendar received",
  );

  if (indian.length === 0) {
    logger.warn(
      "liveIpoCollector [Finnhub]: 0 Indian IPOs returned — Finnhub may have limited " +
      "coverage for NSE/BSE IPOs in the current date range",
    );
    markOk("finnhub", 0);
    return [];
  }

  const ipos: LiveIpo[] = indian.map((item, idx) => {
    const name     = item.name ?? `IPO ${idx + 1}`;
    const rawSym   = item.symbol ?? "";
    const symbol   = rawSym.replace(/\.(NS|BO)$/i, "") || name.split(" ")[0].toUpperCase().slice(0, 8);
    const exchange: "NSE" | "BSE" = rawSym.toUpperCase().endsWith(".BO") ? "BSE" : "NSE";
    const openDate = item.date ? toDisplayDate(item.date) : "TBA";
    const status   = mapFinnhubStatus(item.status, item.date);
    const logo     = assignLogo(name, idx);

    // Issue size: totalSharesValue is in INR (rupees)
    const issueSizeRs = item.totalSharesValue ?? 0;
    const issueSize   = issueSizeRs > 0 ? `₹${Math.round(issueSizeRs / 1e7)} Cr` : "TBA";

    return {
      id:            makeId(name),
      name,
      symbol,
      type:          "Mainboard" as const,
      exchange,
      priceBand:     parseFinnhubPrice(item.price),
      lotSize:       0,      // not in Finnhub
      issueSize,
      openDate,
      closeDate:     "TBA",  // not in Finnhub
      allotmentDate: "TBA",
      listingDate:   "TBA",
      status,
      logoColor:     logo.logoColor,
      logoInitial:   logo.logoInitial,
      industry:      "—",
      rating:        3,
      retail: 0, qib: 0, nii: 0, total: 0,
      gmp: 0, gmpPercent: 0,
    };
  });

  markOk("finnhub", ipos.length);
  logger.info({ count: ipos.length }, "liveIpoCollector [Finnhub]: mapped to LiveIpo");
  return ipos;
}

// ─── Provider 2: Groww ────────────────────────────────────────────────────────
// Blocked from Replit/cloud IPs by Groww's CDN. Kept as a fallback in case
// it becomes accessible from the deployment environment.

interface GrowwItem {
  sid?: string; ipoName?: string; displayName?: string; companyName?: string;
  openDate?: string | number; closeDate?: string | number;
  allotmentDate?: string | number; listingDate?: string | number;
  minPrice?: number; maxPrice?: number; issuePrice?: number;
  lotSize?: number; totalIssueSize?: number | string; issueSize?: number | string;
  status?: string; issueType?: string; exchange?: string;
  sector?: string; industry?: string; symbol?: string;
  subscriptionDetail?: { retail?: number; nii?: number; qib?: number; total?: number };
  subscriptionStatus?: { retail?: number; nii?: number; qib?: number; total?: number };
  gmpDetail?: { gmp?: number; gmpPercent?: number };
}

const GROWW_URLS = [
  "https://groww.in/v1/api/ipo_service/v1/ipo/search/stock?sort=issueOpenDate&order=desc&size=40",
  "https://groww.in/v2/api/ipo_service/v1/ipo/search/stock?sort=issueOpenDate&order=desc&size=40",
];

async function fetchGroww(): Promise<LiveIpo[]> {
  const start = Date.now();
  logger.info("liveIpoCollector [Groww]: attempting fetch");

  for (const url of GROWW_URLS) {
    try {
      const res = await fetch(url, {
        headers: { ...BASE_HEADERS, Accept: "application/json", Origin: "https://groww.in", Referer: "https://groww.in/ipo" },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        markFail("groww", `HTTP ${res.status}`, res.status === 403 || res.status === 429 ? "blocked" : "error");
        logger.warn({ url, status: res.status }, "liveIpoCollector [Groww]: non-200");
        continue;
      }
      const json = await res.json() as { content?: GrowwItem[]; data?: GrowwItem[] } | GrowwItem[];
      const items: GrowwItem[] = Array.isArray(json) ? json : ((json as { content?: GrowwItem[]; data?: GrowwItem[] }).content ?? (json as { data?: GrowwItem[] }).data ?? []);
      if (items.length === 0) { logger.warn({ url }, "liveIpoCollector [Groww]: empty"); continue; }

      const ipos: LiveIpo[] = items.map((item, idx) => {
        const name     = item.ipoName ?? item.displayName ?? item.companyName ?? `IPO ${idx + 1}`;
        const openDate = toDisplayDate(item.openDate);
        const closeDate = toDisplayDate(item.closeDate);
        const listDate  = toDisplayDate(item.listingDate);
        const status    = computeStatus(openDate, closeDate, listDate);
        const minPrice  = item.minPrice ?? item.issuePrice ?? 0;
        const maxPrice  = item.maxPrice ?? item.issuePrice ?? 0;
        const priceBand = minPrice && maxPrice && minPrice !== maxPrice ? `₹${minPrice} – ${maxPrice}` : minPrice ? `₹${minPrice}` : "TBA";
        const rawSize   = item.totalIssueSize ?? item.issueSize ?? 0;
        const sizeNum   = typeof rawSize === "string" ? parseFloat(rawSize) : rawSize;
        const issueSize = sizeNum > 0 ? `₹${Math.round(sizeNum / 1e7)} Cr` : "TBA";
        const rawType   = (item.issueType ?? "").toLowerCase();
        const sub       = item.subscriptionDetail ?? item.subscriptionStatus ?? {};
        const logo      = assignLogo(name, idx);
        return {
          id: makeId(name), name, symbol: item.symbol ?? item.sid?.split("_")[0] ?? name.split(" ")[0].toUpperCase().slice(0, 8),
          type: rawType.includes("sme") ? "SME" : "Mainboard",
          exchange: ((item.exchange ?? "NSE").includes("BSE") && !(item.exchange ?? "").includes("NSE") ? "BSE" : "NSE") as "NSE" | "BSE",
          priceBand, lotSize: item.lotSize ?? 0, issueSize, openDate, closeDate,
          allotmentDate: toDisplayDate(item.allotmentDate), listingDate: listDate, status,
          logoColor: logo.logoColor, logoInitial: logo.logoInitial, industry: item.sector ?? item.industry ?? "—", rating: 3,
          retail: sub.retail ?? 0, qib: sub.qib ?? 0, nii: sub.nii ?? 0, total: sub.total ?? 0,
          gmp: item.gmpDetail?.gmp ?? 0, gmpPercent: item.gmpDetail?.gmpPercent ?? 0,
        };
      });

      logger.info({ url, count: ipos.length, durationMs: Date.now() - start }, "liveIpoCollector [Groww]: success");
      markOk("groww", ipos.length);
      return ipos;
    } catch (err) {
      logger.warn({ url, err }, "liveIpoCollector [Groww]: request failed");
    }
  }
  markFail("groww", "all Groww URLs failed or blocked", "blocked");
  return [];
}

// ─── Provider 3: Yahoo Finance IPO Calendar ───────────────────────────────────

async function fetchYahooCalendar(): Promise<LiveIpo[]> {
  const start  = Date.now();
  const now    = new Date();
  const from   = new Date(now); from.setMonth(from.getMonth() - 6);
  const to     = new Date(now); to.setMonth(to.getMonth() + 6);
  const fmt    = (d: Date) => d.toISOString().slice(0, 10);
  const url    = `https://finance.yahoo.com/calendar/ipo?from=${fmt(from)}&to=${fmt(to)}`;

  logger.info("liveIpoCollector [Yahoo]: attempting IPO calendar fetch");
  try {
    const res = await fetch(url, {
      headers: { ...BASE_HEADERS, Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      markFail("yahooCalendar", `HTTP ${res.status}`, res.status === 403 ? "blocked" : "error");
      logger.warn({ status: res.status }, "liveIpoCollector [Yahoo]: non-200");
      return [];
    }
    const html = await res.text();
    const ipos = parseYahooHtmlForIndian(html);
    markOk("yahooCalendar", ipos.length);
    logger.info({ count: ipos.length, durationMs: Date.now() - start }, "liveIpoCollector [Yahoo]: parse complete");
    return ipos;
  } catch (err) {
    markFail("yahooCalendar", err);
    logger.warn({ err }, "liveIpoCollector [Yahoo]: request failed");
    return [];
  }
}

function parseYahooHtmlForIndian(html: string): LiveIpo[] {
  const rows = (html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []).slice(1);
  const ipos: LiveIpo[] = [];
  for (const row of rows) {
    const cells = (row.match(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi) ?? [])
      .map(c => c.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").trim());
    if (cells.length < 3) continue;
    const ticker = cells[1] ?? "";
    if (!ticker.endsWith(".NS") && !ticker.endsWith(".BO")) continue;
    const name   = cells[0];
    const logo   = assignLogo(name, ipos.length);
    const openDate = toDisplayDate(cells[3]);
    ipos.push({
      id: makeId(name), name,
      symbol: ticker.replace(/\.(NS|BO)$/, ""),
      type: "Mainboard", exchange: ticker.endsWith(".BO") ? "BSE" : "NSE",
      priceBand: "TBA", lotSize: 0, issueSize: "TBA",
      openDate, closeDate: "TBA", allotmentDate: "TBA", listingDate: "TBA",
      status: computeStatus(openDate, "TBA", "TBA"),
      logoColor: logo.logoColor, logoInitial: logo.logoInitial,
      industry: "—", rating: 3, retail: 0, qib: 0, nii: 0, total: 0, gmp: 0, gmpPercent: 0,
    });
  }
  return ipos;
}

// ─── Provider 4: NSE Archives CSV ─────────────────────────────────────────────

const NSE_ARCHIVE_URLS = [
  "https://nsearchives.nseindia.com/ipo/download/IPO_Report.csv",
  "https://nsearchives.nseindia.com/ipo/all-ipo.csv",
];

async function fetchNseArchives(): Promise<LiveIpo[]> {
  const start = Date.now();
  logger.info("liveIpoCollector [NSE Archives]: attempting CSV fetch");
  for (const url of NSE_ARCHIVE_URLS) {
    try {
      const res = await fetch(url, {
        headers: { ...BASE_HEADERS, Accept: "text/csv,text/plain,*/*", Referer: "https://nsearchives.nseindia.com" },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        markFail("nseArchives", `HTTP ${res.status}`, res.status === 403 ? "blocked" : "error");
        logger.warn({ url, status: res.status }, "liveIpoCollector [NSE Archives]: non-200");
        continue;
      }
      const text = await res.text();
      if (!text.includes(",")) { logger.warn({ url }, "liveIpoCollector [NSE Archives]: not CSV"); continue; }
      const ipos = parseNseCsv(text);
      markOk("nseArchives", ipos.length);
      logger.info({ url, count: ipos.length, durationMs: Date.now() - start }, "liveIpoCollector [NSE Archives]: success");
      return ipos;
    } catch (err) {
      logger.warn({ url, err }, "liveIpoCollector [NSE Archives]: request failed");
    }
  }
  markFail("nseArchives", "all NSE archive URLs blocked or 404", "blocked");
  return [];
}

function parseNseCsv(csv: string): LiveIpo[] {
  const lines = csv.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const header = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/"/g, ""));
  const idx = (keys: string[]) => { for (const k of keys) { const i = header.findIndex(h => h.includes(k)); if (i >= 0) return i; } return -1; };
  const iName = idx(["company","name","ipo"]); if (iName < 0) return [];
  const iOpen = idx(["open"]); const iClose = idx(["close"]); const iList = idx(["listing"]);
  const iPrice = idx(["price"]); const iLot = idx(["lot"]); const iSize = idx(["size"]);
  const ipos: LiveIpo[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",").map(c => c.trim().replace(/"/g, ""));
    if (cells.length < 3) continue;
    const name = cells[iName] ?? ""; if (!name || name.length < 2) continue;
    const openDate  = iOpen  >= 0 ? toDisplayDate(cells[iOpen])  : "TBA";
    const closeDate = iClose >= 0 ? toDisplayDate(cells[iClose]) : "TBA";
    const listDate  = iList  >= 0 ? toDisplayDate(cells[iList])  : "TBA";
    const rawPrice  = iPrice >= 0 ? cells[iPrice].replace(/[^0-9.-]/g, "") : "";
    const priceBand = rawPrice ? `₹${rawPrice}` : "TBA";
    const lotSize   = iLot >= 0 ? parseInt(cells[iLot]) || 0 : 0;
    const rawSize   = iSize >= 0 ? cells[iSize] : ""; const issueSize = rawSize ? `₹${rawSize} Cr` : "TBA";
    const logo      = assignLogo(name, ipos.length);
    ipos.push({
      id: makeId(name), name, symbol: name.split(" ")[0].toUpperCase().slice(0, 8),
      type: "Mainboard", exchange: "NSE", priceBand, lotSize, issueSize,
      openDate, closeDate, allotmentDate: "TBA", listingDate: listDate,
      status: computeStatus(openDate, closeDate, listDate),
      logoColor: logo.logoColor, logoInitial: logo.logoInitial,
      industry: "—", rating: 3, retail: 0, qib: 0, nii: 0, total: 0, gmp: 0, gmpPercent: 0,
    });
  }
  return ipos;
}

// ─── Provider 5: Moneycontrol ─────────────────────────────────────────────────

const MC_URLS = [
  "https://api.moneycontrol.com/mcapi/v1/ipo/ipo-listing?category=all&limit=30",
  "https://priceapi.moneycontrol.com/pricefeed/ipo/ipo-listing?limit=30",
];

async function fetchMoneycontrol(): Promise<LiveIpo[]> {
  const start = Date.now();
  logger.info("liveIpoCollector [Moneycontrol]: attempting fetch");
  for (const url of MC_URLS) {
    try {
      const res = await fetch(url, {
        headers: { ...BASE_HEADERS, Accept: "application/json", Referer: "https://www.moneycontrol.com/ipo/", Origin: "https://www.moneycontrol.com" },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) { markFail("moneycontrol", `HTTP ${res.status}`, "blocked"); logger.warn({ url, status: res.status }, "liveIpoCollector [Moneycontrol]: non-200"); continue; }
      const json = await res.json() as { data?: Array<{ company_name?: string; issue_open_date?: string; issue_close_date?: string; listing_date?: string; issue_price?: string | number; lot_size?: string | number; issue_size?: string | number }> } | Array<{ company_name?: string }>;
      const items = Array.isArray(json) ? json : ((json as { data?: Array<{ company_name?: string }> }).data ?? []);
      if (items.length === 0) { logger.warn({ url }, "liveIpoCollector [Moneycontrol]: empty"); continue; }
      const ipos: LiveIpo[] = items.map((item, idx) => {
        const name = (item as { company_name?: string }).company_name ?? `IPO ${idx + 1}`;
        const openDate = toDisplayDate((item as { issue_open_date?: string }).issue_open_date);
        const closeDate = toDisplayDate((item as { issue_close_date?: string }).issue_close_date);
        const listDate  = toDisplayDate((item as { listing_date?: string }).listing_date);
        const rawPrice  = String((item as { issue_price?: string | number }).issue_price ?? "").replace(/[^0-9.-]/g, "");
        const logo = assignLogo(name, idx);
        return {
          id: makeId(name), name, symbol: name.split(" ")[0].toUpperCase().slice(0, 8),
          type: "Mainboard" as const, exchange: "NSE" as const,
          priceBand: rawPrice ? `₹${rawPrice}` : "TBA",
          lotSize: parseInt(String((item as { lot_size?: string | number }).lot_size ?? "0")) || 0,
          issueSize: String((item as { issue_size?: string | number }).issue_size ?? "") ? `₹${(item as { issue_size?: string | number }).issue_size} Cr` : "TBA",
          openDate, closeDate, allotmentDate: "TBA", listingDate: listDate,
          status: computeStatus(openDate, closeDate, listDate),
          logoColor: logo.logoColor, logoInitial: logo.logoInitial,
          industry: "—", rating: 3, retail: 0, qib: 0, nii: 0, total: 0, gmp: 0, gmpPercent: 0,
        };
      });
      markOk("moneycontrol", ipos.length);
      logger.info({ url, count: ipos.length, durationMs: Date.now() - start }, "liveIpoCollector [Moneycontrol]: success");
      return ipos;
    } catch (err) { logger.warn({ url, err }, "liveIpoCollector [Moneycontrol]: request failed"); }
  }
  markFail("moneycontrol", "all Moneycontrol URLs blocked", "blocked");
  return [];
}

// ─── Name similarity (for Finnhub merge deduplication) ────────────────────────

function nameSimilar(a: string, b: string): boolean {
  const clean = (s: string) => s.toLowerCase()
    .replace(/\b(ltd|limited|inc|pvt|private|corp|corporation|technologies|tech|solutions|india|enterprises)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
  const ca = clean(a).slice(0, 18);
  const cb = clean(b).slice(0, 18);
  if (!ca || !cb || ca.length < 4 || cb.length < 4) return false;
  return ca.includes(cb) || cb.includes(ca) ||
    (ca.length >= 8 && cb.length >= 8 && ca.slice(0, 8) === cb.slice(0, 8));
}

// ─── Main entry point ─────────────────────────────────────────────────────────

export interface CollectorResult {
  ipos: LiveIpo[];
  providerUsed: string | null;
  allFailed: boolean;
  finnhubConfigured: boolean;
}

export async function collectLiveIpos(): Promise<CollectorResult> {
  const start = Date.now();
  const finnhubConfigured = !!process.env["FINNHUB_TOKEN"]?.trim();
  logger.info({ finnhubConfigured }, "liveIpoCollector: === starting provider cascade ===");

  // ── Priority 1: IPO Watch (full data — Mainboard + SME) ─────────────────
  let ipowatchIpos: LiveIpo[] = [];
  try {
    ipowatchIpos = await collectIpoWatch();
    markOk("ipowatch", ipowatchIpos.length);
    logger.info({ count: ipowatchIpos.length }, "liveIpoCollector [IPO Watch]: result");
  } catch (err) {
    markFail("ipowatch", err);
    logger.warn({ err }, "liveIpoCollector [IPO Watch]: threw");
  }

  if (ipowatchIpos.length > 0) {
    // Merge Finnhub on top to pick up any IPOs ipowatch missed
    let merged = [...ipowatchIpos];
    if (finnhubConfigured) {
      try {
        const finnhubIpos = await fetchFinnhub();
        let added = 0;
        for (const fi of finnhubIpos) {
          if (!merged.some(r => nameSimilar(r.name, fi.name))) {
            merged.push(fi);
            added++;
          }
        }
        if (added > 0) logger.info({ added }, "liveIpoCollector: Finnhub merge added new IPOs on top of IPO Watch");
      } catch { /* Finnhub merge failure is non-fatal */ }
    }
    logger.info({ count: merged.length, durationMs: Date.now() - start }, "liveIpoCollector: IPO Watch succeeded");
    return { ipos: merged, providerUsed: "IPO Watch", allFailed: false, finnhubConfigured };
  }

  // ── Priority 2: IPO Smart (SME-specific fallback) ────────────────────────
  let iposmartIpos: LiveIpo[] = [];
  try {
    iposmartIpos = await collectIpoSmart();
    markOk("iposmart", iposmartIpos.length);
    logger.info({ count: iposmartIpos.length }, "liveIpoCollector [IPO Smart]: result");
  } catch (err) {
    markFail("iposmart", err);
    logger.warn({ err }, "liveIpoCollector [IPO Smart]: threw");
  }

  if (iposmartIpos.length > 0) {
    // Merge Finnhub (Mainboard) on top of iposmart SME data
    let merged = [...iposmartIpos];
    if (finnhubConfigured) {
      try {
        const finnhubIpos = await fetchFinnhub();
        let added = 0;
        for (const fi of finnhubIpos) {
          if (!merged.some(r => nameSimilar(r.name, fi.name))) {
            merged.push(fi);
            added++;
          }
        }
        if (added > 0) logger.info({ added }, "liveIpoCollector: Finnhub merge added Mainboard IPOs on top of IPO Smart");
      } catch { /* non-fatal */ }
    }
    logger.info({ count: merged.length, durationMs: Date.now() - start }, "liveIpoCollector: IPO Smart succeeded");
    return { ipos: merged, providerUsed: "IPO Smart", allFailed: false, finnhubConfigured };
  }

  // ── Priorities 3–7: linear cascade ──────────────────────────────────────
  const providers: Array<{ key: string; name: string; fn: () => Promise<LiveIpo[]> }> = [
    { key: "finnhub",       name: "Finnhub",         fn: fetchFinnhub        },
    { key: "groww",         name: "Groww",           fn: fetchGroww          },
    { key: "yahooCalendar", name: "Yahoo Finance",   fn: fetchYahooCalendar  },
    { key: "nseArchives",   name: "NSE Archives",    fn: fetchNseArchives    },
    { key: "moneycontrol",  name: "Moneycontrol",    fn: fetchMoneycontrol   },
  ];

  for (const provider of providers) {
    try {
      const ipos = await provider.fn();
      if (ipos.length > 0) {
        logger.info(
          { provider: provider.name, count: ipos.length, durationMs: Date.now() - start },
          "liveIpoCollector: provider succeeded",
        );
        return { ipos, providerUsed: provider.name, allFailed: false, finnhubConfigured };
      }
      logger.warn({ provider: provider.name }, "liveIpoCollector: provider returned 0 — trying next");
    } catch (err) {
      logger.warn({ provider: provider.name, err }, "liveIpoCollector: provider threw — trying next");
    }
  }

  if (!finnhubConfigured) {
    logger.error(
      "liveIpoCollector: NO LIVE DATA — IPO Watch unavailable and FINNHUB_TOKEN not set. " +
      "Set FINNHUB_TOKEN (free at https://finnhub.io) as a fallback.",
    );
  } else {
    logger.warn({ durationMs: Date.now() - start }, "liveIpoCollector: all providers failed");
  }

  return { ipos: [], providerUsed: null, allFailed: true, finnhubConfigured };
}
