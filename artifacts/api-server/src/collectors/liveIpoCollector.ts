import { parseIpoDate as strictIssueDate, formatIpoDate as displayIssueDate } from "../lib/ipoDateUtils";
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
import { computeLiveStatus, getCurrentIST } from "../lib/ipoDateUtils";
import { collectIpoWatch } from "./ipowatchCollector";
import { collectIpoSmart } from "./iposmartCollector";
import { collectInvestorGainIpos } from "./chittorgarhCollector";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ─── Shared output type ───────────────────────────────────────────────────────

export interface LiveIpo {
  id: string;
  name: string;
  symbol: string;
  type: "Mainboard" | "SME";
  exchange: "NSE" | "BSE";
  priceBand: string;
  lotSize: number | null;
  issueSize: string;
  openDate: string;
  closeDate: string;
  allotmentDate: string;
  listingDate: string;
  status: "upcoming" | "live" | "closed" | "listed" | "withdrawn" | "cancelled";
  logoColor: string;
  logoInitial: string;
  industry: string;
  rating: number;
  retail: number | null;
  qib: number | null;
  nii: number | null;
  total: number | null;
  gmp: number | null;
  gmpPercent: number | null;
  logoUrl?: string | null;
  sourceUrl?: string | null;
  sourceObservationTime?: Date | null;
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
  nse:           { name: "NSE Official API",     status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  bse:           { name: "BSE Official API",     status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  gmp:           { name: "IPO Guru GMP API",     status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  ipowatch:      { name: "IPO Watch (primary)",  status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  investorgain:  { name: "InvestorGain (live)",  status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  iposmart:      { name: "IPO Smart (SME)",       status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  finnhub:       { name: "Finnhub",              status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  groww:         { name: "Groww",                status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  yahooCalendar: { name: "Yahoo Finance",        status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  nseArchives:   { name: "NSE Archives CSV",     status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  moneycontrol:  { name: "Moneycontrol",         status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  ipoalerts:     { name: "IPO Alerts (API)",     status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  indianapi:     { name: "Indian API (API)",     status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  ipoguru:       { name: "IPO Guru (API)",       status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
  mock:          { name: "Mock Data Engine",     status: "unknown", lastAttempt: null, lastSuccess: null, lastError: null, lastCount: 0 },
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
  if (typeof input === "number" && Number.isFinite(input)) {
    const d = new Date(input > 1e10 ? input : input * 1000);
    if (!Number.isFinite(d.getTime())) return "TBA";
    return displayIssueDate(strictIssueDate(d.toISOString().slice(0, 10)));
  }
  return displayIssueDate(strictIssueDate(typeof input === "string" ? input : null));
}

function parseDateStr(s: string): Date | null {
  return strictIssueDate(s);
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

// ─── Circuit Breaker & Queue States ──────────────────────────────────────────

const breakers = {
  nse: { failCount: 0, degraded: false },
  bse: { failCount: 0, degraded: false },
  gmp: { failCount: 0, degraded: false },
};

function recordSuccess(source: "nse" | "bse" | "gmp") {
  breakers[source].failCount = 0;
  if (breakers[source].degraded) {
    logger.info(`Circuit breaker: ${source.toUpperCase()} has recovered`);
    breakers[source].degraded = false;
  }
}

function recordFailure(source: "nse" | "bse" | "gmp") {
  breakers[source].failCount++;
  if (breakers[source].failCount >= 3) {
    if (!breakers[source].degraded) {
      logger.error(`Circuit breaker triggered: ${source.toUpperCase()} is now DEGRADED`);
      breakers[source].degraded = true;
    }
  }
}

interface GmpRecord {
  name: string;
  gmp: number;
  gmpPercent: number;
  updatedAt: string;
}

export async function fetchGmpData(ipoNames: string[]): Promise<GmpRecord[]> {
  const token = process.env.IPOGURU_API_KEY?.trim();
  if (!token) {
    logger.warn("fetchGmpData: IPOGURU_API_KEY not configured — skipping GMP fetch");
    return [];
  }

  if (breakers.gmp.degraded) {
    logger.warn("fetchGmpData: circuit breaker degraded — skipping GMP fetch");
    return [];
  }

  logger.info({ count: ipoNames.length }, "fetchGmpData: fetching GMP records");
  try {
    const results: GmpRecord[] = [];
    // Queue-like rate limiter: process one by one with a delay to stay well under 15 req/min
    for (const name of ipoNames) {
      await sleep(200);
      try {
        const url = `https://www.ipoguru.in/api/v1/gmp?name=${encodeURIComponent(name)}`;
        const res = await fetch(url, {
          headers: { "X-API-KEY": token },
          signal: AbortSignal.timeout(6000),
        });
        if (res.status === 429) {
          logger.warn("fetchGmpData: hit rate limit (429)");
          recordFailure("gmp");
          break;
        }
        if (res.ok) {
          const json = await res.json() as any;
          results.push({
            name,
            gmp: json.gmp ?? 0,
            gmpPercent: json.gmpPercent ?? 0,
            updatedAt: json.updatedAt ?? new Date().toISOString(),
          });
        }
      } catch (err) {
        logger.warn({ name, err }, "fetchGmpData: failed to fetch GMP for single IPO");
      }
    }
    recordSuccess("gmp");
    return results;
  } catch (err) {
    recordFailure("gmp");
    logger.warn({ err }, "fetchGmpData: failed");
    return [];
  }
}

export async function fetchNseMainboardIpos(): Promise<LiveIpo[]> {
  if (breakers.nse.degraded) {
    logger.warn("fetchNseMainboardIpos: circuit breaker degraded — skipping official fetch");
    return [];
  }

  try {
    const url = "https://nsearchives.nseindia.com/ipo/download/IPO_Report.csv";
    const res = await fetch(url, {
      headers: BASE_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      recordFailure("nse");
      return [];
    }
    const csv = await res.text();
    const lines = csv.split("\n");
    const ipos: LiveIpo[] = [];
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const cols = line.split(",");
      if (cols.length < 6) continue;
      const name = cols[0].trim();
      const openDate = cols[1]?.trim();
      const closeDate = cols[2]?.trim();
      const priceBand = cols[3]?.trim();
      const lotSize = parseInt(cols[4]?.trim() ?? "0") || 0;
      const issueSize = cols[5]?.trim();
      
      const logo = assignLogo(name, i);
      const open = toDisplayDate(openDate);
      const close = toDisplayDate(closeDate);
      const status = computeLiveStatus(open, close, null);

      ipos.push({
        id: makeId(name),
        name,
        symbol: name.split(" ")[0].toUpperCase().slice(0, 8),
        type: "Mainboard",
        exchange: "NSE",
        priceBand: priceBand ? `₹${priceBand}` : "TBA",
        lotSize,
        issueSize: issueSize ? `₹${issueSize} Cr` : "TBA",
        openDate: open,
        closeDate: close,
        allotmentDate: "TBA",
        listingDate: "TBA",
        status,
        logoColor: logo.logoColor,
        logoInitial: logo.logoInitial,
        industry: "—",
        rating: 3,
        retail: 0, qib: 0, nii: 0, total: 0,
        gmp: 0, gmpPercent: 0,
      });
    }
    recordSuccess("nse");
    return ipos;
  } catch (err) {
    recordFailure("nse");
    logger.warn({ err }, "fetchNseMainboardIpos failed");
    return [];
  }
}

export async function fetchBseSmeIpos(): Promise<LiveIpo[]> {
  if (breakers.bse.degraded) {
    logger.warn("fetchBseSmeIpos: circuit breaker degraded — skipping official fetch");
    return [];
  }

  try {
    const url = "https://api.bseindia.com/BseIndiaAPI/api/GetIPOFileList/w?status=active";
    const res = await fetch(url, {
      headers: { ...BASE_HEADERS, Referer: "https://www.bseindia.com/" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      recordFailure("bse");
      return [];
    }
    const items = await res.json() as any[];
    const ipos: LiveIpo[] = items.map((item, idx) => {
      const name = item.CompanyName ?? "Unknown IPO";
      const logo = assignLogo(name, idx);
      const open = toDisplayDate(item.OpenDate);
      const close = toDisplayDate(item.CloseDate);
      const status = computeLiveStatus(open, close, null);

      return {
        id: makeId(name),
        name,
        symbol: item.Symbol ?? name.split(" ")[0].toUpperCase().slice(0, 8),
        type: "SME",
        exchange: "BSE",
        priceBand: item.IssuePrice ? `₹${item.IssuePrice}` : "TBA",
        lotSize: item.MinBidQty ?? 0,
        issueSize: item.IssueSize ? `₹${item.IssueSize} Cr` : "TBA",
        openDate: open,
        closeDate: close,
        allotmentDate: "TBA",
        listingDate: "TBA",
        status,
        logoColor: logo.logoColor,
        logoInitial: logo.logoInitial,
        industry: "—",
        rating: 3,
        retail: 0, qib: 0, nii: 0, total: 0,
        gmp: 0, gmpPercent: 0,
      };
    });
    recordSuccess("bse");
    return ipos;
  } catch (err) {
    recordFailure("bse");
    logger.warn({ err }, "fetchBseSmeIpos failed");
    return [];
  }
}

export function normalizeToIpoModel(raw: any, gmp?: GmpRecord): LiveIpo {
  return {
    id: raw.id,
    name: raw.name,
    symbol: raw.symbol,
    type: raw.type,
    exchange: raw.exchange,
    priceBand: raw.priceBand,
    lotSize: raw.lotSize,
    issueSize: raw.issueSize,
    openDate: raw.openDate,
    closeDate: raw.closeDate,
    allotmentDate: raw.allotmentDate,
    listingDate: raw.listingDate,
    status: raw.status,
    logoColor: raw.logoColor,
    logoInitial: raw.logoInitial,
    industry: raw.industry,
    rating: raw.rating,
    retail: raw.retail,
    qib: raw.qib,
    nii: raw.nii,
    total: raw.total,
    gmp: gmp ? gmp.gmp : (raw.gmp ?? 0),
    gmpPercent: gmp ? gmp.gmpPercent : (raw.gmpPercent ?? 0),
    logoUrl: raw.logoUrl ?? null,
  };
}

// ─── Mock Data Fallback ───────────────────────────────────────────────────────

async function fetchMockData(): Promise<LiveIpo[]> {
  logger.info("liveIpoCollector [Mock]: generating dynamic mock IPO data for testing");
  const now = new Date();
  
  const fmt = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  
  const d = (daysOffset: number) => {
    const copy = new Date(now);
    copy.setDate(copy.getDate() + daysOffset);
    return fmt(copy);
  };

  return [
    {
      id: "mock-swiggy",
      name: "Swiggy Limited (Mock)",
      symbol: "SWIGGY",
      type: "Mainboard",
      exchange: "NSE",
      priceBand: "₹371 – 390",
      lotSize: 38,
      issueSize: "₹11,327 Cr",
      openDate: d(-1),
      closeDate: d(1),
      allotmentDate: d(3),
      listingDate: d(6),
      status: "live",
      logoColor: "#FF6900",
      logoInitial: "S",
      industry: "E-Commerce / Delivery",
      rating: 4,
      retail: 2.1, qib: 5.4, nii: 3.2, total: 3.6,
      gmp: 42,
      gmpPercent: 10.8,
    },
    {
      id: "mock-ola",
      name: "Ola Electric (Mock)",
      symbol: "OLAELEC",
      type: "Mainboard",
      exchange: "NSE",
      priceBand: "₹72 – 76",
      lotSize: 197,
      issueSize: "₹6,145 Cr",
      openDate: d(-5),
      closeDate: d(-3),
      allotmentDate: d(-1),
      listingDate: d(2),
      status: "closed",
      logoColor: "#2563EB",
      logoInitial: "O",
      industry: "EV Mobility",
      rating: 3,
      retail: 3.8, qib: 6.1, nii: 4.0, total: 4.3,
      gmp: 8,
      gmpPercent: 10.5,
    },
    {
      id: "mock-firstcry",
      name: "FirstCry.com (Mock)",
      symbol: "FIRSTCRY",
      type: "Mainboard",
      exchange: "BSE",
      priceBand: "₹440 – 465",
      lotSize: 32,
      issueSize: "₹4,193 Cr",
      openDate: d(3),
      closeDate: d(5),
      allotmentDate: d(7),
      listingDate: d(10),
      status: "upcoming",
      logoColor: "#EC4899",
      logoInitial: "F",
      industry: "Baby & Kids Retail",
      rating: 4,
      retail: 0, qib: 0, nii: 0, total: 0,
      gmp: 55,
      gmpPercent: 11.8,
    },
    {
      id: "mock-zomato",
      name: "Zomato Limited (Mock)",
      symbol: "ZOMATO",
      type: "Mainboard",
      exchange: "NSE",
      priceBand: "₹72 – 76",
      lotSize: 190,
      issueSize: "₹9,375 Cr",
      openDate: d(-15),
      closeDate: d(-12),
      allotmentDate: d(-10),
      listingDate: d(-7),
      status: "listed",
      logoColor: "#E23744",
      logoInitial: "Z",
      industry: "Food Delivery",
      rating: 5,
      retail: 7.4, qib: 54.3, nii: 32.8, total: 38.2,
      gmp: 115,
      gmpPercent: 151.3,
    },
    {
      id: "mock-sme-vedic",
      name: "Vedic Agro Sciences (Mock)",
      symbol: "VEDICAGRO",
      type: "SME",
      exchange: "NSE",
      priceBand: "₹45 – 48",
      lotSize: 3000,
      issueSize: "₹24.5 Cr",
      openDate: d(-1),
      closeDate: d(1),
      allotmentDate: d(4),
      listingDate: d(7),
      status: "live",
      logoColor: "#10B981",
      logoInitial: "V",
      industry: "Agrochemicals",
      rating: 4,
      retail: 12.4, qib: 2.1, nii: 8.5, total: 8.9,
      gmp: 15,
      gmpPercent: 31.25,
    },
    {
      id: "mock-sme-orion",
      name: "Orion Infra Projects (Mock)",
      symbol: "ORION",
      type: "SME",
      exchange: "BSE",
      priceBand: "₹80 – 85",
      lotSize: 1600,
      issueSize: "₹18.2 Cr",
      openDate: d(-4),
      closeDate: d(-2),
      allotmentDate: d(0),
      listingDate: d(3),
      status: "closed",
      logoColor: "#8B5CF6",
      logoInitial: "O",
      industry: "Infrastructure",
      rating: 3,
      retail: 28.5, qib: 12.0, nii: 18.4, total: 20.3,
      gmp: 22,
      gmpPercent: 25.88,
    },
    {
      id: "mock-sme-rajsree",
      name: "Rajsree Electricals (Mock)",
      symbol: "RAJSREE",
      type: "SME",
      exchange: "NSE",
      priceBand: "₹60 – 63",
      lotSize: 2000,
      issueSize: "₹12.8 Cr",
      openDate: d(2),
      closeDate: d(4),
      allotmentDate: d(6),
      listingDate: d(9),
      status: "upcoming",
      logoColor: "#F59E0B",
      logoInitial: "R",
      industry: "Electrical Equipment",
      rating: 3,
      retail: 0, qib: 0, nii: 0, total: 0,
      gmp: 12,
      gmpPercent: 19.05,
    },
    {
      id: "mock-sme-listed",
      name: "Neo Tech Solutions (Mock)",
      symbol: "NEOTECH",
      type: "SME",
      exchange: "NSE",
      priceBand: "₹110 – 115",
      lotSize: 1200,
      issueSize: "₹32.4 Cr",
      openDate: d(-12),
      closeDate: d(-9),
      allotmentDate: d(-7),
      listingDate: d(-4),
      status: "listed",
      logoColor: "#06B6D4",
      logoInitial: "N",
      industry: "IT Services",
      rating: 4,
      retail: 42.1, qib: 18.5, nii: 58.2, total: 44.8,
      gmp: 85,
      gmpPercent: 73.91,
    }
  ];
}

// ─── Provider integrations ───────────────────────────────────────────────────

async function fetchIpoAlerts(): Promise<LiveIpo[]> {
  const token = process.env["IPOALERTS_API_KEY"]?.trim();
  if (!token) {
    markFail("ipoalerts", "IPOALERTS_API_KEY env var not set", "unconfigured");
    return [];
  }
  logger.info("liveIpoCollector [IPO Alerts]: fetching IPOs");
  try {
    const res = await fetch("https://api.ipoalerts.in/ipos", {
      headers: { "x-api-key": token, Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      markFail("ipoalerts", `HTTP ${res.status}`);
      return [];
    }
    const json = await res.json() as { ipos?: any[] };
    const items = json.ipos ?? [];
    const ipos: LiveIpo[] = items.map((item, idx) => {
      const name = item.name ?? "Unknown IPO";
      const logo = assignLogo(name, idx);
      const type = (item.type ?? "").toUpperCase() === "SME" ? "SME" : "Mainboard";
      const openDate = toDisplayDate(item.startDate);
      const closeDate = toDisplayDate(item.endDate);
      const listingDate = toDisplayDate(item.listingDate);
      const status = computeStatus(openDate, closeDate, listingDate);
      
      return {
        id: makeId(name),
        name,
        symbol: item.symbol ?? name.split(" ")[0].toUpperCase().slice(0, 8),
        type,
        exchange: (item.exchange ?? "NSE").toUpperCase().includes("BSE") ? "BSE" : "NSE",
        priceBand: item.priceRange ? `₹${item.priceRange}` : "TBA",
        lotSize: item.minQty ?? 0,
        issueSize: item.issueSize ?? "TBA",
        openDate,
        closeDate,
        allotmentDate: toDisplayDate(item.allotmentDate),
        listingDate,
        status,
        logoColor: logo.logoColor,
        logoInitial: logo.logoInitial,
        industry: item.about?.slice(0, 30) ?? "—",
        rating: 3,
        retail: item.gmp?.retail ?? 0,
        qib: item.gmp?.qib ?? 0,
        nii: item.gmp?.nii ?? 0,
        total: item.gmp?.total ?? 0,
        gmp: item.gmp?.gmp ?? 0,
        gmpPercent: item.gmp?.gmpPercent ?? 0,
      };
    });
    markOk("ipoalerts", ipos.length);
    return ipos;
  } catch (err) {
    markFail("ipoalerts", err);
    return [];
  }
}

async function fetchIndianApi(): Promise<LiveIpo[]> {
  const token = process.env["INDIANAPI_API_KEY"]?.trim();
  if (!token) {
    markFail("indianapi", "INDIANAPI_API_KEY env var not set", "unconfigured");
    return [];
  }
  logger.info("liveIpoCollector [Indian API]: fetching IPOs");
  try {
    const res = await fetch("https://stock.indianapi.in/ipo", {
      headers: { "x-api-key": token, Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      markFail("indianapi", `HTTP ${res.status}`);
      return [];
    }
    const items = await res.json() as any[];
    const ipos: LiveIpo[] = items.map((item, idx) => {
      const name = item.ipoName ?? "Unknown IPO";
      const logo = assignLogo(name, idx);
      const isSme = (item.type ?? "").toUpperCase() === "SME" || name.toUpperCase().includes("SME") || (item.issueSize && parseFloat(item.issueSize) < 50 && item.issueSize.toLowerCase().includes("cr"));
      const type = isSme ? "SME" : "Mainboard";
      const openDate = toDisplayDate(item.openDate);
      const closeDate = toDisplayDate(item.closeDate);
      const listingDate = toDisplayDate(item.listingDate);
      const status = computeStatus(openDate, closeDate, listingDate);

      return {
        id: makeId(name),
        name,
        symbol: item.symbol ?? name.split(" ")[0].toUpperCase().slice(0, 8),
        type,
        exchange: (item.exchange ?? "NSE").toUpperCase().includes("BSE") ? "BSE" : "NSE",
        priceBand: item.issuePrice ? `₹${item.issuePrice}` : "TBA",
        lotSize: item.lotSize ?? 0,
        issueSize: item.issueSize ?? "TBA",
        openDate,
        closeDate,
        allotmentDate: toDisplayDate(item.allotmentDate),
        listingDate,
        status,
        logoColor: logo.logoColor,
        logoInitial: logo.logoInitial,
        industry: "—",
        rating: 3,
        retail: 0, qib: 0, nii: 0, total: 0,
        gmp: 0, gmpPercent: 0,
      };
    });
    markOk("indianapi", ipos.length);
    return ipos;
  } catch (err) {
    markFail("indianapi", err);
    return [];
  }
}

async function fetchIpoGuru(): Promise<LiveIpo[]> {
  const token = process.env["IPOGURU_API_KEY"]?.trim();
  if (!token) {
    markFail("ipoguru", "IPOGURU_API_KEY env var not set", "unconfigured");
    return [];
  }
  logger.info("liveIpoCollector [IPO Guru]: fetching IPOs");
  try {
    const res = await fetch("https://www.ipoguru.in/api/v1/ipos", {
      headers: { "X-API-KEY": token, Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      markFail("ipoguru", `HTTP ${res.status}`);
      return [];
    }
    const items = await res.json() as any[];
    const ipos: LiveIpo[] = items.map((item, idx) => {
      const name = item.name ?? "Unknown IPO";
      const logo = assignLogo(name, idx);
      const type = (item.type ?? "").toUpperCase() === "SME" ? "SME" : "Mainboard";
      const openDate = toDisplayDate(item.openDate);
      const closeDate = toDisplayDate(item.closeDate);
      const listingDate = toDisplayDate(item.listingDate);
      const status = computeStatus(openDate, closeDate, listingDate);

      return {
        id: makeId(name),
        name,
        symbol: item.symbol ?? name.split(" ")[0].toUpperCase().slice(0, 8),
        type,
        exchange: (item.exchange ?? "NSE").toUpperCase().includes("BSE") ? "BSE" : "NSE",
        priceBand: item.priceBand ?? "TBA",
        lotSize: item.lotSize ?? 0,
        issueSize: item.issueSize ?? "TBA",
        openDate,
        closeDate,
        allotmentDate: toDisplayDate(item.allotmentDate),
        listingDate,
        status,
        logoColor: logo.logoColor,
        logoInitial: logo.logoInitial,
        industry: item.industry ?? "—",
        rating: 3,
        retail: item.subscription?.retail ?? 0,
        qib: item.subscription?.qib ?? 0,
        nii: item.subscription?.nii ?? 0,
        total: item.subscription?.total ?? 0,
        gmp: item.gmp ?? 0,
        gmpPercent: item.gmpPercent ?? 0,
      };
    });
    markOk("ipoguru", ipos.length);
    return ipos;
  } catch (err) {
    markFail("ipoguru", err);
    return [];
  }
}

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
  const useMock = process.env.USE_MOCK_DATA === "true";

  if (useMock) {
    logger.info("liveIpoCollector: USE_MOCK_DATA is active. Bypassing live cascade.");
    const mockIpos = await fetchMockData();
    markOk("mock", mockIpos.length);
    return {
      ipos: mockIpos,
      providerUsed: "Mock Data Engine",
      allFailed: false,
      finnhubConfigured,
    };
  }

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
      } catch { /* non-fatal */ }
    }
    logger.info({ count: merged.length, durationMs: Date.now() - start }, "liveIpoCollector: IPO Watch succeeded");
    return { ipos: merged, providerUsed: "IPO Watch", allFailed: false, finnhubConfigured };
  }

  // ── Priority 2: InvestorGain (live GMP & subscription feed) ─────────────
  let igIpos: LiveIpo[] = [];
  try {
    igIpos = await collectInvestorGainIpos();
    markOk("investorgain", igIpos.length);
    logger.info({ count: igIpos.length }, "liveIpoCollector [InvestorGain]: result");
  } catch (err) {
    markFail("investorgain", err);
    logger.warn({ err }, "liveIpoCollector [InvestorGain]: threw");
  }

  if (igIpos.length > 0) {
    logger.info({ count: igIpos.length, durationMs: Date.now() - start }, "liveIpoCollector: InvestorGain succeeded");
    return { ipos: igIpos, providerUsed: "InvestorGain", allFailed: false, finnhubConfigured };
  }

  // ── Priority 3: IPO Smart (SME-specific fallback) ────────────────────────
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

async function fetchOfficialExchangeData(): Promise<LiveIpo[]> {
  logger.info("liveIpoCollector: fetching official NSE and BSE exchange data");
  const nseData = await fetchNseMainboardIpos();
  const bseData = await fetchBseSmeIpos();
  const combined = [...nseData, ...bseData];
  
  if (combined.length > 0) {
    const names = combined.map(i => i.name);
    const gmpList = await fetchGmpData(names);
    
    return combined.map(raw => {
      const gmp = gmpList.find(g => nameSimilar(g.name, raw.name));
      return normalizeToIpoModel(raw, gmp);
    });
  }
  return [];
}

  // ── Priorities 3–11: linear cascade ──────────────────────────────────────
  const providers: Array<{ key: string; name: string; fn: () => Promise<LiveIpo[]> }> = [
    { key: "official",      name: "Official Exchange API", fn: fetchOfficialExchangeData },
    { key: "ipoalerts",     name: "IPO Alerts",      fn: fetchIpoAlerts      },
    { key: "indianapi",     name: "Indian API",      fn: fetchIndianApi      },
    { key: "ipoguru",       name: "IPO Guru",        fn: fetchIpoGuru        },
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
