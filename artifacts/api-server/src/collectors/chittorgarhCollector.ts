/**
 * Chittorgarh HTML scraper for upcoming + open Indian IPOs.
 *
 * Strategy: fetch the HTML listing pages and extract IPO rows from the
 * standard <table> structure.  The scraper is best-effort — if the page
 * is blocked or the HTML structure changes the function returns [] and
 * the aggregator falls back to the curated seed.
 *
 * Tested URLs (no login required, no JSON API used):
 *   - https://www.chittorgarh.com/ipo/all-ipo-list/
 *
 * Column order (as of mid-2026):
 *   Company | Open Date | Close Date | Allot Date | Listing Date |
 *   Issue Size | Price Band | Lot Size | Subscription
 */

import { logger } from "../lib/logger";

export interface ChittorgarhIpo {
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
  retail: number;
  qib: number;
  nii: number;
  total: number;
  gmp: number;
  gmpPercent: number;
  rating: number;
}

const LOGO_COLORS = [
  "#0EA5E9", "#8B5CF6", "#EC4899", "#F59E0B", "#16A34A",
  "#DC2626", "#1E3A8A", "#0F766E", "#7C3AED", "#EF4444",
];

// ─── Date helpers ─────────────────────────────────────────────────────────────

const MONTH_MAP: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
  january: 0, february: 1, march: 2, april: 3, june: 5, july: 6, august: 7,
  september: 8, october: 9, november: 10, december: 11,
};

function parseFlexDate(s: string): Date | null {
  if (!s || s === "TBA" || s === "-" || s === "—") return null;
  // "Jul 14, 2026" or "14 Jul 2026" or "2026-07-14"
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
  // "14-Jul-2026"
  const m3 = s.match(/^(\d{1,2})-([A-Za-z]+)-(\d{4})$/);
  if (m3) {
    const mon = MONTH_MAP[m3[2].toLowerCase()];
    if (mon !== undefined) return new Date(parseInt(m3[3]), mon, parseInt(m3[1]));
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function toDisplayDate(s: string): string {
  const d = parseFlexDate(s);
  if (!d) return s || "TBA";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function computeStatus(
  openDate: string,
  closeDate: string,
  listingDate: string,
): "upcoming" | "live" | "closed" | "listed" {
  const open    = parseFlexDate(openDate);
  const close   = parseFlexDate(closeDate);
  const listing = parseFlexDate(listingDate);
  const now     = new Date();
  const today   = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (listing && today > listing) return "listed";
  if (!open || !close) return "upcoming";
  const closeEnd = new Date(close.getFullYear(), close.getMonth(), close.getDate(), 23, 59, 59);
  if (today < open) return "upcoming";
  if (now <= closeEnd) return "live";
  return "closed";
}

// ─── Minimal HTML table parser ────────────────────────────────────────────────

/** Extract all text cells from every <tr> in the HTML string. */
function extractTableRows(html: string): string[][] {
  const rows: string[][] = [];
  // Match each <tr>...</tr>
  const trRe = /<tr[\s>][^]*?<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRe.exec(html)) !== null) {
    const trHtml = trMatch[0];
    // Extract td/th cell text
    const cellRe = /<t[dh][\s>][^]*?<\/t[dh]>/gi;
    const cells: string[] = [];
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(trHtml)) !== null) {
      // Strip tags, decode &amp; entities, collapse whitespace
      const text = cellMatch[0]
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&nbsp;/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&#8377;/g, "₹")
        .replace(/&[a-z]+;/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      cells.push(text);
    }
    if (cells.length >= 3) rows.push(cells);
  }
  return rows;
}

/** Try to detect which column contains each field based on header row. */
interface ColMap {
  name: number;
  open: number;
  close: number;
  listing: number;
  price: number;
  lot: number;
  size: number;
  sub: number;
  type: number;
  allotment: number;
}

const DEFAULT_COLS: ColMap = {
  name: 0, open: 1, close: 2, listing: 4,
  price: 6, lot: 7, size: 5, sub: 8,
  type: -1, allotment: 3,
};

function detectColumns(header: string[]): ColMap {
  const cols = { ...DEFAULT_COLS };
  header.forEach((h, i) => {
    const l = h.toLowerCase();
    if (l.includes("company") || l.includes("ipo name"))     cols.name      = i;
    else if (l.includes("open"))                              cols.open      = i;
    else if (l.includes("close"))                             cols.close     = i;
    else if (l.includes("allot"))                             cols.allotment = i;
    else if (l.includes("listing"))                           cols.listing   = i;
    else if (l.includes("issue size") || l.includes("size"))  cols.size      = i;
    else if (l.includes("price") || l.includes("band"))       cols.price     = i;
    else if (l.includes("lot"))                               cols.lot       = i;
    else if (l.includes("sub"))                               cols.sub       = i;
    else if (l.includes("type") || l.includes("sme"))         cols.type      = i;
  });
  return cols;
}

function cellText(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return "";
  return row[idx].trim();
}

// ─── Main fetch ───────────────────────────────────────────────────────────────

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.5",
  "Accept-Encoding": "gzip, deflate",
  "Cache-Control": "no-cache",
};

const URLS = [
  "https://www.chittorgarh.com/ipo/all-ipo-list/",
  "https://www.chittorgarh.com/report/upcoming-ipo-schedule/",
  "https://www.investorgain.com/ipo/upcoming-ipo/",
];

async function fetchPage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
    if (!res.ok) {
      logger.warn({ url, status: res.status }, "chittorgarhCollector: page returned non-200");
      return null;
    }
    const text = await res.text();
    logger.info({ url, bytes: text.length }, "chittorgarhCollector: page fetched");
    return text;
  } catch (err) {
    logger.warn({ url, err }, "chittorgarhCollector: page fetch failed");
    return null;
  }
}

function parseIposFromHtml(html: string, sourceLabel: string): ChittorgarhIpo[] {
  const rows = extractTableRows(html);
  if (rows.length < 2) {
    logger.warn({ sourceLabel, rowCount: rows.length }, "chittorgarhCollector: too few rows parsed");
    return [];
  }

  // First row that looks like a header (has ≥4 non-numeric cells)
  let headerIdx = 0;
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const nonNumeric = rows[i].filter((c) => !/^\d/.test(c) && c.length > 1).length;
    if (nonNumeric >= 4) { headerIdx = i; break; }
  }

  const cols = detectColumns(rows[headerIdx]);
  logger.info({ sourceLabel, headerIdx, cols }, "chittorgarhCollector: column map detected");

  const ipos: ChittorgarhIpo[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    const name = cellText(row, cols.name);
    if (!name || name.length < 3 || /^\d+$/.test(name)) continue;
    // Skip rows that look like headers again
    if (name.toLowerCase().includes("company") || name.toLowerCase().includes("ipo name")) continue;

    const openRaw     = cellText(row, cols.open);
    const closeRaw    = cellText(row, cols.close);
    const listingRaw  = cellText(row, cols.listing);
    const allotRaw    = cellText(row, cols.allotment);
    const priceRaw    = cellText(row, cols.price);
    const lotRaw      = cellText(row, cols.lot);
    const sizeRaw     = cellText(row, cols.size);
    const subRaw      = cellText(row, cols.sub);
    const typeRaw     = cellText(row, cols.type).toLowerCase();

    const openDate    = toDisplayDate(openRaw);
    const closeDate   = toDisplayDate(closeRaw);
    const listingDate = toDisplayDate(listingRaw);
    const allotDate   = toDisplayDate(allotRaw);

    const price = priceRaw.replace(/[^\d–\-\s]/g, "").trim();
    const priceBand = price ? `₹${price}` : "TBA";

    const lotSize = parseInt(lotRaw.replace(/[^0-9]/g, "")) || 0;

    const issueSizeNum = parseFloat(sizeRaw.replace(/[^0-9.]/g, "")) || 0;
    const issueSize = issueSizeNum > 0 ? `₹${issueSizeNum.toFixed(0)} Cr` : "TBA";

    const total = parseFloat(subRaw.replace(/[^0-9.]/g, "")) || 0;

    const type: "Mainboard" | "SME" =
      typeRaw.includes("sme") || typeRaw.includes("emerge") ? "SME" : "Mainboard";

    const status = computeStatus(openDate, closeDate, listingDate);

    const symbol = name.split(" ")[0].toUpperCase().slice(0, 8);
    const id = `cgr-${symbol.toLowerCase()}-${openRaw.replace(/[^0-9]/g, "").slice(0, 6)}`;
    const logoColor = LOGO_COLORS[ipos.length % LOGO_COLORS.length];

    ipos.push({
      id,
      name,
      symbol,
      type,
      exchange: "NSE",
      priceBand,
      lotSize,
      issueSize,
      openDate,
      closeDate,
      allotmentDate: allotDate,
      listingDate,
      status,
      logoColor,
      logoInitial: name.charAt(0).toUpperCase(),
      industry: "—",
      retail: 0,
      qib: 0,
      nii: 0,
      total,
      gmp: 0,
      gmpPercent: 0,
      rating: 3,
    });
  }

  logger.info({ sourceLabel, count: ipos.length }, "chittorgarhCollector: IPOs extracted from HTML");
  return ipos;
}

export async function collectChittorgarhIpos(): Promise<ChittorgarhIpo[]> {
  logger.info("chittorgarhCollector: starting HTML scrape");
  for (const url of URLS) {
    const html = await fetchPage(url);
    if (!html) continue;
    const ipos = parseIposFromHtml(html, url);
    if (ipos.length > 0) {
      logger.info({ url, count: ipos.length }, "chittorgarhCollector: success");
      return ipos;
    }
    logger.warn({ url }, "chittorgarhCollector: page loaded but no IPOs parsed — trying next URL");
  }
  logger.warn("chittorgarhCollector: all URLs failed — returning []");
  return [];
}
