import { logger } from "../lib/logger";

export interface NseIpo {
  id: string;
  name: string;
  symbol: string;
  type: "Mainboard" | "SME";
  exchange: "NSE";
  priceBand: string;
  lotSize: number;
  issueSize: string;
  openDate: string;
  closeDate: string;
  listingDate: string;
  status: "upcoming" | "live" | "closed" | "listed";
  logoColor: string;
  logoInitial: string;
  industry: string;
  retail: number;
  qib: number;
  nii: number;
  total: number;
}

const LOGO_COLORS = [
  "#0EA5E9","#8B5CF6","#EC4899","#F59E0B","#16A34A",
  "#DC2626","#1E3A8A","#0F766E","#7C3AED","#EF4444",
];

function computeStatus(openDate: string, closeDate: string, listingDate: string): "upcoming" | "live" | "closed" | "listed" {
  const parse = (s: string) => { const d = new Date(s); return isNaN(d.getTime()) ? null : d; };
  const open = parse(openDate);
  const close = parse(closeDate);
  const listing = parse(listingDate);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (listing && today > listing) return "listed";
  if (!open || !close) return "upcoming";
  const closeEnd = new Date(close.getFullYear(), close.getMonth(), close.getDate(), 23, 59, 59);
  if (today < open) return "upcoming";
  if (now <= closeEnd) return "live";
  return "closed";
}

function isoToDisplay(s: string): string {
  if (!s || s === "TBA") return "TBA";
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

interface NseApiItem {
  companyName?: string;
  symbol?: string;
  series?: string;
  issueType?: string;
  openDate?: string;
  closeDate?: string;
  issueStartDate?: string;
  issueEndDate?: string;
  listingDate?: string;
  issuePrice?: string | number;
  minBidQuantity?: number | string;
  issueSize?: number | string;
  subscriptionStatus?: string;
  subscription?: number | string;
  noOfTime?: number | string;
  category?: string;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 2,
  baseDelayMs = 1000,
  label = "operation",
): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === maxRetries) {
        logger.warn({ err, attempt, label }, `${label}: all retries exhausted`);
        throw err;
      }
      const delayMs = baseDelayMs * Math.pow(2, attempt);
      logger.warn({ err, attempt, delayMs, label }, `${label}: attempt ${attempt + 1} failed, retrying`);
      await sleep(delayMs);
    }
  }
  throw new Error("unreachable");
}

async function doNseFetch(): Promise<NseApiItem[]> {
  const homeRes = await fetch("https://www.nseindia.com", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.5",
    },
    signal: AbortSignal.timeout(8000),
  });

  const rawCookies = homeRes.headers.get("set-cookie") ?? "";
  const cookies = rawCookies.split(",").map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");
  logger.info({ cookieCount: cookies.split(";").length }, "NSE collector: homepage fetched");

  // Primary active endpoint: /api/ipo-current-issue
  let apiRes = await fetch("https://www.nseindia.com/api/ipo-current-issue", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "application/json, text/plain, */*",
      Referer: "https://www.nseindia.com/market-data/all-upcoming-issues-ipo",
      "X-Requested-With": "XMLHttpRequest",
      Cookie: cookies,
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!apiRes.ok) {
    // Fallback to legacy endpoint if current-issue returned error
    apiRes = await fetch("https://www.nseindia.com/api/allIpo", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json, text/plain, */*",
        Referer: "https://www.nseindia.com/market-data/all-upcoming-issues-ipo",
        "X-Requested-With": "XMLHttpRequest",
        Cookie: cookies,
      },
      signal: AbortSignal.timeout(10000),
    });
  }

  if (!apiRes.ok) {
    logger.warn({ status: apiRes.status }, "NSE official API returned non-200");
    throw new Error(`NSE API ${apiRes.status}`);
  }

  const json = await apiRes.json() as { upcoming?: NseApiItem[]; current?: NseApiItem[]; closed?: NseApiItem[] } | NseApiItem[];
  if (Array.isArray(json)) return json;
  return [
    ...(json.upcoming ?? []),
    ...(json.current ?? []),
    ...(json.closed ?? []),
  ];
}

function mapNseItem(item: NseApiItem, idx: number): NseIpo {
  const name = item.companyName ?? `NSE IPO ${idx + 1}`;
  const symbol = item.symbol ?? name.split(" ")[0].toUpperCase().slice(0, 8);
  const rawType = (item.issueType ?? item.series ?? "").toLowerCase();
  const type: "Mainboard" | "SME" = (rawType === "sm" || rawType.includes("sme")) ? "SME" : "Mainboard";

  const rawOpen = item.issueStartDate ?? item.openDate ?? "TBA";
  const rawClose = item.issueEndDate ?? item.closeDate ?? "TBA";
  const openDate = isoToDisplay(rawOpen);
  const closeDate = isoToDisplay(rawClose);
  const listingDate = isoToDisplay(item.listingDate ?? "TBA");

  let priceBand = "TBA";
  if (item.issuePrice) {
    const rawPrice = String(item.issuePrice);
    const rangeMatch = rawPrice.match(/(\d+)\s*(?:to|-)\s*(?:Rs\.?)?\s*(\d+)/i);
    if (rangeMatch) {
      priceBand = `₹${rangeMatch[1]} – ₹${rangeMatch[2]}`;
    } else {
      const singleMatch = rawPrice.replace(/[^\d]/g, "");
      if (singleMatch) priceBand = `₹${singleMatch}`;
    }
  }

  const lotSize = typeof item.minBidQuantity === "number"
    ? item.minBidQuantity
    : parseInt(String(item.minBidQuantity ?? "0")) || 0;

  let issueSize = "TBA";
  if (item.issueSize) {
    issueSize = typeof item.issueSize === "number" ? `₹${item.issueSize} Cr` : String(item.issueSize);
    if (!issueSize.includes("Cr") && !issueSize.includes("₹")) {
      issueSize = `${issueSize} Shares`;
    }
  }

  const status = computeStatus(rawOpen, rawClose, item.listingDate ?? "");

  const subVal = item.noOfTime ?? item.subscription;
  const sub = typeof subVal === "number"
    ? subVal
    : parseFloat(String(subVal ?? "0")) || 0;

  return {
    id: `nse-${symbol.toLowerCase()}`,
    name,
    symbol,
    type,
    exchange: "NSE",
    priceBand,
    lotSize,
    issueSize,
    openDate,
    closeDate,
    listingDate,
    status,
    logoColor: LOGO_COLORS[idx % LOGO_COLORS.length],
    logoInitial: name.charAt(0).toUpperCase(),
    industry: "—",
    retail: 0,
    qib: 0,
    nii: 0,
    total: sub,
  };
}

export async function collectNseIpos(): Promise<NseIpo[]> {
  try {
    const raw = await withRetry(doNseFetch, 2, 1000, "NSE collector");
    if (raw.length === 0) return [];
    const mapped = raw.map((item, idx) => mapNseItem(item, idx));
    logger.info({ count: mapped.length }, "NSE collector: fetched IPOs");
    return mapped;
  } catch (err) {
    logger.warn({ err }, "NSE collector: blocked or timed out (expected in server env)");
    return [];
  }
}
