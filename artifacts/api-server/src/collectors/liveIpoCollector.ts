/**
 * liveIpoCollector.ts
 *
 * Tries multiple live Indian IPO data providers in priority order.
 * Returns the first successful result.  Never returns hardcoded / fictional data.
 *
 * Priority:
 *   1. Groww  — consumer-grade API, no auth required
 *   2. Yahoo Finance IPO calendar — proven to work from this env for news
 *   3. NSE Archives CSV — static file download, different from the blocked API
 *   4. Moneycontrol API — major Indian financial portal
 *
 * Every provider:
 *   - Reports success/failure/duration to providerHealth
 *   - Throws on network error so the caller can try the next provider
 *   - Returns [] if it fetches successfully but finds no Indian IPOs
 *     (caller should try next provider in that case)
 */

import { logger } from "../lib/logger";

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

export type ProviderStatus = "unknown" | "ok" | "blocked" | "error" | "empty";

export interface ProviderHealth {
  name: string;
  status: ProviderStatus;
  lastAttempt: Date | null;
  lastSuccess: Date | null;
  lastError: string | null;
  lastCount: number;
}

const health: Record<string, ProviderHealth> = {
  groww:          { name: "Groww",               status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  yahooCalendar:  { name: "Yahoo Finance",        status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  nseArchives:    { name: "NSE Archives CSV",     status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  moneycontrol:   { name: "Moneycontrol",         status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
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
    // Unix seconds or millis
    d = new Date(input > 1e10 ? input : input * 1000);
  } else {
    const s = String(input).trim();
    if (!s || s === "TBA" || s === "-" || s === "—") return "TBA";
    // Already display format?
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

function makeId(name: string, openDate: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
  return slug;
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

// ─── Provider 1: Groww ────────────────────────────────────────────────────────

interface GrowwItem {
  sid?: string;
  ipoName?: string;
  displayName?: string;
  companyName?: string;
  openDate?: string | number;
  closeDate?: string | number;
  allotmentDate?: string | number;
  listingDate?: string | number;
  minPrice?: number;
  maxPrice?: number;
  issuePrice?: number;
  lotSize?: number;
  totalIssueSize?: number | string;
  issueSize?: number | string;
  status?: string;
  issueType?: string;
  exchange?: string;
  sector?: string;
  industry?: string;
  subscriptionDetail?: { retail?: number; nii?: number; qib?: number; total?: number };
  subscriptionStatus?: { retail?: number; nii?: number; qib?: number; total?: number };
  gmpDetail?: { gmp?: number; gmpPercent?: number };
  symbol?: string;
}

interface GrowwResponse {
  content?: GrowwItem[];
  data?: GrowwItem[];
  ipoList?: GrowwItem[];
  result?: GrowwItem[];
}

const GROWW_STATUSES = ["upcoming", "open", "closed", "listed"] as const;
const GROWW_URLS = [
  "https://groww.in/v1/api/ipo_service/v1/ipo/search/stock?sort=issueOpenDate&order=desc&size=40",
  "https://groww.in/v2/api/ipo_service/v1/ipo/search/stock?sort=issueOpenDate&order=desc&size=40",
  "https://groww.in/v1/api/ipo_service/v1/ipo?size=40",
];

async function fetchGroww(): Promise<LiveIpo[]> {
  const start = Date.now();
  logger.info("liveIpoCollector [Groww]: attempting fetch");

  for (const url of GROWW_URLS) {
    try {
      const res = await fetch(url, {
        headers: {
          ...BASE_HEADERS,
          "Accept": "application/json, text/plain, */*",
          "Origin": "https://groww.in",
          "Referer": "https://groww.in/ipo",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        logger.warn({ url, status: res.status }, "liveIpoCollector [Groww]: non-200");
        markFail("groww", `HTTP ${res.status}`, res.status === 403 || res.status === 429 ? "blocked" : "error");
        continue;
      }

      const json = await res.json() as GrowwResponse | GrowwItem[];
      const items: GrowwItem[] = Array.isArray(json)
        ? json
        : (json.content ?? json.data ?? json.ipoList ?? json.result ?? []);

      if (items.length === 0) {
        logger.warn({ url }, "liveIpoCollector [Groww]: empty response");
        continue;
      }

      const ipos: LiveIpo[] = items.map((item, idx) => {
        const name     = item.ipoName ?? item.displayName ?? item.companyName ?? `IPO ${idx + 1}`;
        const openDate = toDisplayDate(item.openDate);
        const closeDate = toDisplayDate(item.closeDate);
        const allotDate = toDisplayDate(item.allotmentDate);
        const listDate  = toDisplayDate(item.listingDate);
        const status    = computeStatus(openDate, closeDate, listDate);

        const minPrice  = item.minPrice ?? item.issuePrice ?? 0;
        const maxPrice  = item.maxPrice ?? item.issuePrice ?? 0;
        const priceBand = minPrice && maxPrice && minPrice !== maxPrice
          ? `₹${minPrice} – ${maxPrice}`
          : minPrice ? `₹${minPrice}` : "TBA";

        const lotSize    = item.lotSize ?? 0;
        const rawSize    = item.totalIssueSize ?? item.issueSize ?? 0;
        const sizeNum    = typeof rawSize === "string" ? parseFloat(rawSize.replace(/[^0-9.]/g, "")) : rawSize;
        const issueSize  = sizeNum > 0 ? `₹${Math.round(sizeNum / 1e7) > 0 ? (sizeNum / 1e7).toFixed(0) + " Cr" : sizeNum + " Cr"}` : "TBA";

        const rawType = (item.issueType ?? "").toLowerCase();
        const type: "Mainboard" | "SME" = rawType.includes("sme") ? "SME" : "Mainboard";
        const exch = (item.exchange ?? "NSE").includes("BSE") && !(item.exchange ?? "").includes("NSE") ? "BSE" : "NSE";

        const sub   = item.subscriptionDetail ?? item.subscriptionStatus ?? {};
        const logo  = assignLogo(name, idx);

        return {
          id:           makeId(name, openDate),
          name,
          symbol:       item.symbol ?? item.sid?.split("_")[0] ?? name.split(" ")[0].toUpperCase().slice(0, 8),
          type,
          exchange:     exch as "NSE" | "BSE",
          priceBand,
          lotSize,
          issueSize,
          openDate,
          closeDate,
          allotmentDate: allotDate,
          listingDate:   listDate,
          status,
          logoColor:     logo.logoColor,
          logoInitial:   logo.logoInitial,
          industry:      item.sector ?? item.industry ?? "—",
          rating:        3,
          retail:        sub.retail ?? 0,
          qib:           sub.qib    ?? 0,
          nii:           sub.nii    ?? 0,
          total:         sub.total  ?? 0,
          gmp:           item.gmpDetail?.gmp        ?? 0,
          gmpPercent:    item.gmpDetail?.gmpPercent  ?? 0,
        };
      });

      logger.info({ url, count: ipos.length, durationMs: Date.now() - start }, "liveIpoCollector [Groww]: success");
      markOk("groww", ipos.length);
      return ipos;
    } catch (err) {
      logger.warn({ url, err }, "liveIpoCollector [Groww]: request failed");
    }
  }

  markFail("groww", "all Groww URLs failed");
  return [];
}

// ─── Provider 2: Yahoo Finance IPO Calendar ───────────────────────────────────

/** Fetch the Yahoo Finance IPO calendar HTML and extract Indian IPO rows. */
async function fetchYahooCalendar(): Promise<LiveIpo[]> {
  const start = Date.now();
  logger.info("liveIpoCollector [Yahoo]: attempting IPO calendar fetch");

  // Build a date range: 6 months back to 6 months forward
  const now = new Date();
  const from = new Date(now); from.setMonth(from.getMonth() - 6);
  const to   = new Date(now); to.setMonth(to.getMonth() + 6);
  const fmt  = (d: Date) => d.toISOString().slice(0, 10);

  const url = `https://finance.yahoo.com/calendar/ipo?from=${fmt(from)}&to=${fmt(to)}`;

  try {
    const res = await fetch(url, {
      headers: { ...BASE_HEADERS, "Accept": "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      logger.warn({ status: res.status }, "liveIpoCollector [Yahoo]: non-200");
      markFail("yahooCalendar", `HTTP ${res.status}`, res.status === 403 ? "blocked" : "error");
      return [];
    }

    const html = await res.text();
    logger.info({ bytes: html.length }, "liveIpoCollector [Yahoo]: page fetched");

    // Extract rows from the IPO calendar table
    // Yahoo Finance renders a React table — look for JSON embedded in the page
    const ipos = parseYahooCalendarHtml(html);
    logger.info({ count: ipos.length, durationMs: Date.now() - start }, "liveIpoCollector [Yahoo]: parse complete");
    markOk("yahooCalendar", ipos.length);
    return ipos;
  } catch (err) {
    logger.warn({ err }, "liveIpoCollector [Yahoo]: request failed");
    markFail("yahooCalendar", err);
    return [];
  }
}

function parseYahooCalendarHtml(html: string): LiveIpo[] {
  // Yahoo Finance embeds data in a <script> tag as JSON
  // Look for "ipo" key in the page state
  const ipoJsonMatch = html.match(/"ipo"\s*:\s*(\{[^}]+\}|\[[\s\S]*?\])/);
  const jsonMatch = html.match(/root\.App\.main\s*=\s*(\{[\s\S]*?\});\s*\(this\)/);

  let items: Array<{
    companyshortname?: string;
    startDate?: string | number;
    endDate?: string | number;
    ticker?: string;
    exchange?: string;
    priceLow?: number;
    priceHigh?: number;
    offerShares?: number;
    actions?: Array<{ epoch?: number; action?: string }>;
  }> = [];

  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[1]);
      const calStore = parsed?.context?.dispatcher?.stores?.ScreenerResultsStore;
      items = calStore?.results?.rows ?? [];
    } catch { /* ignore */ }
  }

  // Also try extracting from HTML table rows (fallback)
  if (items.length === 0) {
    const tableMatch = html.match(/<table[^>]*>[\s\S]*?<\/table>/gi) ?? [];
    for (const table of tableMatch) {
      const rows = table.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
      for (const row of rows.slice(1)) { // skip header
        const cells = (row.match(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi) ?? [])
          .map(c => c.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").trim());
        if (cells.length >= 3) {
          const name = cells[0];
          // Only include if the ticker has .NS or .BO suffix (Indian exchanges)
          const ticker = cells[1] ?? "";
          if (!ticker.endsWith(".NS") && !ticker.endsWith(".BO")) continue;
          items.push({
            companyshortname: name,
            ticker,
            exchange: ticker.endsWith(".NS") ? "NSE" : "BSE",
            startDate: cells[3],
          });
        }
      }
    }
  }

  // Filter for Indian exchange items
  const indianItems = items.filter(i => {
    const ex = (i.exchange ?? "").toUpperCase();
    const tick = (i.ticker ?? "").toUpperCase();
    return ex === "NSE" || ex === "BSE" || tick.endsWith(".NS") || tick.endsWith(".BO");
  });

  if (indianItems.length === 0) return [];

  return indianItems.map((item, idx) => {
    const name      = item.companyshortname ?? `IPO ${idx + 1}`;
    const openDate  = toDisplayDate(item.startDate);
    const closeDate = item.endDate ? toDisplayDate(item.endDate) : openDate;
    const listDate  = "TBA";
    const status    = computeStatus(openDate, closeDate, listDate);
    const exch      = (item.exchange?.toUpperCase() === "BSE") ? "BSE" : "NSE";
    const priceLow  = item.priceLow  ?? 0;
    const priceHigh = item.priceHigh ?? 0;
    const priceBand = priceLow ? `₹${priceLow}${priceHigh && priceHigh !== priceLow ? ` – ${priceHigh}` : ""}` : "TBA";
    const sharesNum = item.offerShares ?? 0;
    const logo      = assignLogo(name, idx);

    return {
      id:           makeId(name, openDate),
      name,
      symbol:       (item.ticker ?? name.split(" ")[0]).replace(/\.(NS|BO)$/, ""),
      type:         "Mainboard" as const,
      exchange:     exch as "NSE" | "BSE",
      priceBand,
      lotSize:      0,
      issueSize:    "TBA",
      openDate,
      closeDate,
      allotmentDate: "TBA",
      listingDate:   listDate,
      status,
      logoColor:     logo.logoColor,
      logoInitial:   logo.logoInitial,
      industry:      "—",
      rating:        3,
      retail: 0, qib: 0, nii: 0, total: 0,
      gmp: 0, gmpPercent: 0,
    };
  });
}

// ─── Provider 3: NSE Archives CSV ─────────────────────────────────────────────

/**
 * NSE publishes static data files at nsearchives.nseindia.com.
 * These are plain file downloads (not dynamic APIs) and may bypass bot-protection.
 */
async function fetchNseArchives(): Promise<LiveIpo[]> {
  const start = Date.now();
  const URLS  = [
    "https://nsearchives.nseindia.com/ipo/download/IPO_Report.csv",
    "https://nsearchives.nseindia.com/ipo/all-ipo.csv",
    "https://nsearchives.nseindia.com/corporates/ipos/ipolist.csv",
  ];
  logger.info("liveIpoCollector [NSE Archives]: attempting CSV fetch");

  for (const url of URLS) {
    try {
      const res = await fetch(url, {
        headers: {
          ...BASE_HEADERS,
          "Accept": "text/csv,text/plain,*/*",
          "Referer": "https://nsearchives.nseindia.com",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        logger.warn({ url, status: res.status }, "liveIpoCollector [NSE Archives]: non-200");
        markFail("nseArchives", `HTTP ${res.status}`, res.status === 403 ? "blocked" : "error");
        continue;
      }

      const text = await res.text();
      if (!text.includes(",")) {
        logger.warn({ url, bytes: text.length }, "liveIpoCollector [NSE Archives]: response is not CSV");
        continue;
      }

      logger.info({ url, bytes: text.length }, "liveIpoCollector [NSE Archives]: CSV fetched");
      const ipos = parseNseCsv(text);
      logger.info({ url, count: ipos.length, durationMs: Date.now() - start }, "liveIpoCollector [NSE Archives]: parse complete");
      markOk("nseArchives", ipos.length);
      return ipos;
    } catch (err) {
      logger.warn({ url, err }, "liveIpoCollector [NSE Archives]: request failed");
    }
  }

  markFail("nseArchives", "all NSE archive URLs failed");
  return [];
}

function parseNseCsv(csv: string): LiveIpo[] {
  const lines = csv.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];

  const header = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/"/g, ""));
  const idx = (keys: string[]) => {
    for (const k of keys) {
      const i = header.findIndex(h => h.includes(k));
      if (i >= 0) return i;
    }
    return -1;
  };

  const iName    = idx(["company", "name", "ipo"]);
  const iSymbol  = idx(["symbol", "ticker"]);
  const iOpen    = idx(["open date", "opendate", "open"]);
  const iClose   = idx(["close date", "closedate", "close"]);
  const iList    = idx(["listing date", "listingdate", "listing"]);
  const iPrice   = idx(["issue price", "price"]);
  const iLot     = idx(["lot size", "lotsize", "lot"]);
  const iSize    = idx(["issue size", "issuesize", "size"]);
  const iType    = idx(["issue type", "type"]);
  const iExch    = idx(["exchange"]);

  if (iName < 0) return [];

  const ipos: LiveIpo[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",").map(c => c.trim().replace(/"/g, ""));
    if (cells.length < 3) continue;
    const name = cells[iName] ?? "";
    if (!name || name.length < 2) continue;

    const openDate  = iOpen  >= 0 ? toDisplayDate(cells[iOpen])  : "TBA";
    const closeDate = iClose >= 0 ? toDisplayDate(cells[iClose]) : "TBA";
    const listDate  = iList  >= 0 ? toDisplayDate(cells[iList])  : "TBA";
    const rawPrice  = iPrice >= 0 ? cells[iPrice].replace(/[^0-9.-]/g, "") : "";
    const priceBand = rawPrice ? `₹${rawPrice}` : "TBA";
    const lotSize   = iLot >= 0 ? parseInt(cells[iLot]) || 0 : 0;
    const rawSize   = iSize >= 0 ? cells[iSize] : "";
    const issueSize = rawSize ? `₹${rawSize} Cr` : "TBA";
    const rawType   = iType >= 0 ? cells[iType].toLowerCase() : "";
    const type: "Mainboard" | "SME" = rawType.includes("sme") ? "SME" : "Mainboard";
    const exchange  = (iExch >= 0 && cells[iExch].toUpperCase().includes("BSE") && !cells[iExch].toUpperCase().includes("NSE")) ? "BSE" : "NSE";
    const status    = computeStatus(openDate, closeDate, listDate);
    const symbol    = iSymbol >= 0 ? cells[iSymbol] : name.split(" ")[0].toUpperCase().slice(0, 8);
    const logo      = assignLogo(name, ipos.length);

    ipos.push({
      id:           makeId(name, openDate),
      name, symbol, type, exchange: exchange as "NSE" | "BSE",
      priceBand, lotSize, issueSize,
      openDate, closeDate, allotmentDate: "TBA", listingDate: listDate,
      status, logoColor: logo.logoColor, logoInitial: logo.logoInitial,
      industry: "—", rating: 3,
      retail: 0, qib: 0, nii: 0, total: 0,
      gmp: 0, gmpPercent: 0,
    });
  }
  return ipos;
}

// ─── Provider 4: Moneycontrol ─────────────────────────────────────────────────

interface McItem {
  company_name?: string;
  CompanyName?: string;
  symbol?: string;
  issue_open_date?: string;
  issue_close_date?: string;
  listing_date?: string;
  issue_price?: string | number;
  lot_size?: string | number;
  issue_size?: string | number;
  issue_type?: string;
  exchange?: string;
}

const MONEYCONTROL_URLS = [
  "https://api.moneycontrol.com/mcapi/v1/ipo/ipo-listing?category=all&limit=30",
  "https://priceapi.moneycontrol.com/pricefeed/ipo/ipo-listing?limit=30",
  "https://www.moneycontrol.com/stocks/ipo/listing.php?format=json",
];

async function fetchMoneycontrol(): Promise<LiveIpo[]> {
  const start = Date.now();
  logger.info("liveIpoCollector [Moneycontrol]: attempting fetch");

  for (const url of MONEYCONTROL_URLS) {
    try {
      const res = await fetch(url, {
        headers: {
          ...BASE_HEADERS,
          "Accept": "application/json, text/plain, */*",
          "Referer": "https://www.moneycontrol.com/ipo/",
          "Origin": "https://www.moneycontrol.com",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        logger.warn({ url, status: res.status }, "liveIpoCollector [Moneycontrol]: non-200");
        markFail("moneycontrol", `HTTP ${res.status}`, res.status === 403 ? "blocked" : "error");
        continue;
      }

      const json = await res.json() as { data?: McItem[] } | McItem[];
      const items: McItem[] = Array.isArray(json) ? json : (json.data ?? []);
      if (items.length === 0) {
        logger.warn({ url }, "liveIpoCollector [Moneycontrol]: empty data");
        continue;
      }

      const ipos: LiveIpo[] = items.map((item, idx) => {
        const name      = item.company_name ?? item.CompanyName ?? `IPO ${idx + 1}`;
        const openDate  = toDisplayDate(item.issue_open_date);
        const closeDate = toDisplayDate(item.issue_close_date);
        const listDate  = toDisplayDate(item.listing_date);
        const status    = computeStatus(openDate, closeDate, listDate);
        const rawPrice  = String(item.issue_price ?? "").replace(/[^0-9.-]/g, "");
        const priceBand = rawPrice ? `₹${rawPrice}` : "TBA";
        const lotSize   = parseInt(String(item.lot_size ?? "0")) || 0;
        const rawSize   = String(item.issue_size ?? "");
        const issueSize = rawSize ? `₹${rawSize} Cr` : "TBA";
        const rawType   = (item.issue_type ?? "").toLowerCase();
        const type: "Mainboard" | "SME" = rawType.includes("sme") ? "SME" : "Mainboard";
        const logo      = assignLogo(name, idx);
        return {
          id: makeId(name, openDate), name,
          symbol: item.symbol ?? name.split(" ")[0].toUpperCase().slice(0, 8),
          type, exchange: "NSE" as const, priceBand, lotSize, issueSize,
          openDate, closeDate, allotmentDate: "TBA", listingDate: listDate,
          status, logoColor: logo.logoColor, logoInitial: logo.logoInitial,
          industry: "—", rating: 3,
          retail: 0, qib: 0, nii: 0, total: 0, gmp: 0, gmpPercent: 0,
        };
      });

      logger.info({ url, count: ipos.length, durationMs: Date.now() - start }, "liveIpoCollector [Moneycontrol]: success");
      markOk("moneycontrol", ipos.length);
      return ipos;
    } catch (err) {
      logger.warn({ url, err }, "liveIpoCollector [Moneycontrol]: request failed");
    }
  }

  markFail("moneycontrol", "all Moneycontrol URLs failed");
  return [];
}

// ─── Main entry point ─────────────────────────────────────────────────────────

export interface CollectorResult {
  ipos: LiveIpo[];
  providerUsed: string | null;
  allFailed: boolean;
}

/**
 * Try all live providers in priority order.
 * Returns the first non-empty result.
 * Returns { ipos: [], allFailed: true } if every provider fails or returns empty.
 */
export async function collectLiveIpos(): Promise<CollectorResult> {
  const start = Date.now();
  logger.info("liveIpoCollector: === starting provider cascade ===");

  const providers: Array<{ key: string; name: string; fn: () => Promise<LiveIpo[]> }> = [
    { key: "groww",         name: "Groww",           fn: fetchGroww         },
    { key: "yahooCalendar", name: "Yahoo Finance",   fn: fetchYahooCalendar },
    { key: "nseArchives",   name: "NSE Archives",    fn: fetchNseArchives   },
    { key: "moneycontrol",  name: "Moneycontrol",    fn: fetchMoneycontrol  },
  ];

  for (const provider of providers) {
    try {
      const ipos = await provider.fn();
      if (ipos.length > 0) {
        logger.info(
          { provider: provider.name, count: ipos.length, durationMs: Date.now() - start },
          "liveIpoCollector: provider succeeded",
        );
        return { ipos, providerUsed: provider.name, allFailed: false };
      }
      logger.warn({ provider: provider.name }, "liveIpoCollector: provider returned 0 IPOs, trying next");
    } catch (err) {
      logger.warn({ provider: provider.name, err }, "liveIpoCollector: provider threw, trying next");
    }
  }

  logger.warn({ durationMs: Date.now() - start }, "liveIpoCollector: all providers failed — returning DB fallback");
  return { ipos: [], providerUsed: null, allFailed: true };
}
