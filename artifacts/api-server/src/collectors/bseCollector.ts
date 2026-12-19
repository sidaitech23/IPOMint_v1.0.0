import { logger } from "../lib/logger";

export interface BseIpo {
  id: string;
  name: string;
  symbol: string;
  type: "Mainboard" | "SME";
  exchange: "BSE";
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
  "#F59E0B","#7C3AED","#0EA5E9","#16A34A","#DC2626",
  "#1E3A8A","#EC4899","#0F766E","#8B5CF6","#EF4444",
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

function parseBseDate(s: string): string {
  if (!s) return "TBA";
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

interface BseApiItem {
  SECURITY_CODE?: string | number;
  SECURITY_ID?: string;
  SECURITY_NAME?: string;
  ISSUE_OPEN_DATE?: string;
  ISSUE_CLOSE_DATE?: string;
  LISTING_DATE?: string;
  ISSUE_PRICE?: string | number;
  FACE_VALUE?: string | number;
  MIN_BID_QTY?: number | string;
  ISSUE_SIZE?: string | number;
  ISSUE_TYPE?: string;
  ISSUE_STATUS?: string;
  TOTAL_SUBSCRIPTION?: string | number;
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

async function doBseFetch(): Promise<BseApiItem[]> {
  const url = "https://api.bseindia.com/BseIndiaAPI/api/IPOList/w?&status=upcoming";
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "application/json, text/plain, */*",
      Referer: "https://www.bseindia.com/markets/publicissues/IPODetailes.aspx",
      Origin: "https://www.bseindia.com",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    logger.warn({ status: res.status }, "BSE IPO API returned non-200");
    throw new Error(`BSE API ${res.status}`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    logger.info("BSE API returned WAF challenge page instead of JSON; gracefully bypassing without violating security policies.");
    return [];
  }

  const json = await res.json() as BseApiItem[] | { Table?: BseApiItem[] };
  if (Array.isArray(json)) return json;
  return json.Table ?? [];
}

function mapBseItem(item: BseApiItem, idx: number): BseIpo {
  const name = item.SECURITY_NAME ?? `BSE IPO ${idx + 1}`;
  const symbol = item.SECURITY_ID ?? name.split(" ")[0].toUpperCase().slice(0, 8);
  const rawType = (item.ISSUE_TYPE ?? "").toLowerCase();
  const type: "Mainboard" | "SME" = rawType.includes("sme") || rawType.includes("emerge") ? "SME" : "Mainboard";

  const openDate = parseBseDate(item.ISSUE_OPEN_DATE ?? "");
  const closeDate = parseBseDate(item.ISSUE_CLOSE_DATE ?? "");
  const listingDate = parseBseDate(item.LISTING_DATE ?? "");

  const rawPrice = String(item.ISSUE_PRICE ?? "").replace(/[^\d]/g, "");
  const priceBand = rawPrice ? `₹${rawPrice}` : "TBA";

  const lotSize = typeof item.MIN_BID_QTY === "number"
    ? item.MIN_BID_QTY
    : parseInt(String(item.MIN_BID_QTY ?? "0")) || 0;

  const issueSize = item.ISSUE_SIZE ? `₹${item.ISSUE_SIZE} Cr` : "TBA";
  const status = computeStatus(item.ISSUE_OPEN_DATE ?? "", item.ISSUE_CLOSE_DATE ?? "", item.LISTING_DATE ?? "");

  const sub = typeof item.TOTAL_SUBSCRIPTION === "number"
    ? item.TOTAL_SUBSCRIPTION
    : parseFloat(String(item.TOTAL_SUBSCRIPTION ?? "0")) || 0;

  return {
    id: `bse-${symbol.toLowerCase()}`,
    name,
    symbol,
    type,
    exchange: "BSE",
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

export async function collectBseIpos(): Promise<BseIpo[]> {
  try {
    const raw = await withRetry(doBseFetch, 2, 1000, "BSE collector");
    if (raw.length === 0) return [];
    const mapped = raw.map((item, idx) => mapBseItem(item, idx));
    logger.info({ count: mapped.length }, "BSE collector: fetched IPOs");
    return mapped;
  } catch (err) {
    logger.warn({ err }, "BSE collector: blocked or timed out (expected in server env)");
    return [];
  }
}
