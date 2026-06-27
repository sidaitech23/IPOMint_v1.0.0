/**
 * ipowatchCollector.ts
 *
 * Scrapes https://ipowatch.in for live Indian IPO data.
 *
 * Pages scraped (confirmed 200 from cloud):
 *   - /upcoming-ipo/  → Table 0: Mainboard IPOs; Table 1: SME IPOs (current)
 *                        Table 2: speculative future IPOs (skipped — no valid dates)
 *   - /sme-ipo/       → Table 0: historical/listed SME IPOs with GMP + listing data
 *
 * Date format on upcoming page: "DD-DD Month" range  (e.g. "1-3 July", "29-1 July")
 * Date format on sme-ipo page:  "Mon DD, YYYY"       (e.g. "Dec 31, 2025")
 *
 * Column detection uses colIdx() — matches by header text, NOT fixed position.
 * ALL cheerio parsing is wrapped in try/catch; returns [] gracefully on any error.
 */

import { load } from "cheerio";
import { logger } from "../lib/logger";
import { retryFetch } from "../lib/retryFetch";
import type { LiveIpo } from "./liveIpoCollector";

const BASE = "https://ipowatch.in";

const FETCH_HEADERS = {
  "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept":          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-IN,en;q=0.9",
  "Referer":         "https://ipowatch.in/",
  "Cache-Control":   "no-cache",
};

const TIMEOUT_MS = 15000;

// ─── Logo helpers ─────────────────────────────────────────────────────────────

const LOGO_COLORS = [
  "#0EA5E9","#8B5CF6","#EC4899","#F59E0B","#16A34A",
  "#DC2626","#1E3A8A","#0F766E","#7C3AED","#EF4444",
];

let logoIdx = 0;
function assignLogo() {
  const color = LOGO_COLORS[logoIdx % LOGO_COLORS.length];
  logoIdx++;
  return color;
}

// ─── Parse helpers ────────────────────────────────────────────────────────────

const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

const MONTH_MAP: Record<string, number> = {
  jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, oct:9, nov:10, dec:11,
  january:0, february:1, march:2, april:3, june:5, july:6, august:7,
  september:8, october:9, november:10, december:11,
};

/** Find a column index by searching header text for any of the given keywords (case-insensitive). */
function colIdx(headers: string[], ...keywords: string[]): number {
  for (const kw of keywords) {
    const i = headers.findIndex(h => h.toLowerCase().includes(kw.toLowerCase()));
    if (i >= 0) return i;
  }
  return -1;
}

/**
 * Parse a date range like "1-3 July", "29-1 July", "30-2 July".
 * Returns open and close dates as "D Mon YYYY" strings.
 *
 * If startDay > endDay, the open date is in the previous calendar month.
 * Year is inferred: if end month < current month, assume next year (upcoming IPO).
 */
function parseDateRange(raw: string): { openDate: string; closeDate: string } {
  if (!raw || raw === "-" || raw.toUpperCase() === "TBA") {
    return { openDate: "TBA", closeDate: "TBA" };
  }

  const m = raw.trim().match(/^(\d{1,2})-(\d{1,2})\s+([A-Za-z]+)$/);
  if (!m) return { openDate: "TBA", closeDate: "TBA" };

  const startDay = parseInt(m[1], 10);
  const endDay   = parseInt(m[2], 10);
  const monthKey = m[3].toLowerCase().slice(0, 3);
  const endMonthIdx = MONTH_MAP[monthKey];
  if (endMonthIdx === undefined) return { openDate: "TBA", closeDate: "TBA" };

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear  = now.getFullYear();

  // If end month is before current month, the IPO is in next calendar year
  const endYear = endMonthIdx < currentMonth ? currentYear + 1 : currentYear;

  // If startDay > endDay, the open date is in the previous month
  let startMonthIdx: number;
  let startYear: number;
  if (startDay > endDay) {
    startMonthIdx = endMonthIdx === 0 ? 11 : endMonthIdx - 1;
    startYear     = endMonthIdx === 0 ? endYear - 1 : endYear;
  } else {
    startMonthIdx = endMonthIdx;
    startYear     = endYear;
  }

  return {
    openDate:  `${startDay} ${MONTH_NAMES[startMonthIdx]} ${startYear}`,
    closeDate: `${endDay} ${MONTH_NAMES[endMonthIdx]} ${endYear}`,
  };
}

/**
 * Parse a full date like "Dec 31, 2025" or "Jan 02, 2026".
 * Returns "D Mon YYYY" string (consistent with parseDateRange output).
 */
function parseFullDate(raw: string | undefined | null): string {
  const s = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!s || s === "-" || s === "—" || s.toUpperCase() === "TBA") return "TBA";

  // "Mon DD, YYYY"
  const m1 = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m1) {
    const mon = MONTH_MAP[m1[1].toLowerCase().slice(0, 3)];
    if (mon !== undefined) {
      return `${parseInt(m1[2], 10)} ${MONTH_NAMES[mon]} ${m1[3]}`;
    }
  }

  // Already "D Mon YYYY"
  const m2 = s.match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})$/);
  if (m2) {
    const mon = MONTH_MAP[m2[2].toLowerCase().slice(0, 3)];
    if (mon !== undefined) return `${parseInt(m2[1], 10)} ${MONTH_NAMES[mon]} ${m2[3]}`;
  }

  return "TBA";
}

/**
 * Add n days to a "D Mon YYYY" date string; return "D Mon YYYY".
 * Used to estimate listing date as closeDate + 6 days.
 */
function addDaysToDisplayDate(displayDate: string, n: number): string {
  if (displayDate === "TBA") return "TBA";
  const m = displayDate.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (!m) return displayDate;
  const mon = MONTH_MAP[m[2].toLowerCase()];
  if (mon === undefined) return displayDate;
  const d = new Date(parseInt(m[3], 10), mon, parseInt(m[1], 10));
  d.setDate(d.getDate() + n);
  return `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

/** Parse price band "₹161 to ₹170" or "₹220" → { priceBand, issuePrice } */
function parsePrice(raw: string): { priceBand: string; issuePrice: number } {
  const s = (raw ?? "").trim();
  if (!s || s === "-" || s.toUpperCase() === "TBA" || s.toUpperCase() === "N/A") {
    return { priceBand: "TBA", issuePrice: 0 };
  }
  // Strip currency symbols and spaces for numeric extraction
  const stripped = s.replace(/[₹\s]/g, "");
  const parts = stripped.split(/to|–|-/).map(p => p.replace(/,/g, "").trim());
  if (parts.length >= 2) {
    const lo = parseFloat(parts[0]);
    const hi = parseFloat(parts[parts.length - 1]);
    if (!isNaN(lo) && !isNaN(hi) && hi > 0) {
      return { priceBand: `₹${Math.round(lo)} – ₹${Math.round(hi)}`, issuePrice: hi };
    }
  }
  const single = parseFloat(stripped.replace(/,/g, ""));
  if (!isNaN(single) && single > 0) {
    return { priceBand: `₹${Math.round(single)}`, issuePrice: single };
  }
  return { priceBand: s, issuePrice: 0 };
}

/** Parse GMP "₹14" → { gmp: 14, gmpPercent: 15.56 } */
function parseGmp(raw: string, issuePrice: number): { gmp: number; gmpPercent: number } {
  const s = (raw ?? "").replace(/[₹\s,]/g, "").trim();
  const v = parseFloat(s);
  if (isNaN(v) || v === 0) return { gmp: 0, gmpPercent: 0 };
  const pct = issuePrice > 0 ? parseFloat(((v / issuePrice) * 100).toFixed(2)) : 0;
  return { gmp: v, gmpPercent: pct };
}

/** Extract exchange from Platform string "NSE SME" or "BSE SME" */
function parsePlatform(raw: string): "NSE" | "BSE" {
  return raw.toUpperCase().includes("BSE") ? "BSE" : "NSE";
}

/** Canonical slug ID: strip company suffixes, slugify, max 24 chars. */
function makeId(name: string, prefix?: string): string {
  const base = name
    .toLowerCase()
    .replace(/\b(limited|ltd\.?|pvt\.?|inc\.?|corp\.?)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
  return prefix ? `${prefix}-${base}` : base;
}

// ─── Fetch helper ─────────────────────────────────────────────────────────────

async function fetchPage(path: string): Promise<string | null> {
  const url = `${BASE}${path}`;
  try {
    const res = await retryFetch(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      logger.warn({ url, status: res.status }, "ipowatchCollector: non-200 response");
      return null;
    }
    return res.text();
  } catch (err) {
    logger.warn({ err, url }, "ipowatchCollector: fetch error");
    return null;
  }
}

// ─── Parse /upcoming-ipo/ (Mainboard Table 0 + SME Table 1) ──────────────────

function parseUpcomingPage(html: string): LiveIpo[] {
  const $ = load(html);
  const results: LiveIpo[] = [];

  $("table").each((_ti, table) => {
    const headers: string[] = [];
    $(table).find("th").each((_hi, th) => { headers.push($(th).text().trim()); });
    if (headers.length === 0) return;

    // Skip Table 2 — identified by a DRHP/RHP column (speculative future IPOs)
    if (colIdx(headers, "DRHP", "RHP") >= 0) return;

    // Determine type: SME tables have a "Platform" column (e.g. "NSE SME")
    const platformCol = colIdx(headers, "Platform");
    const isSme       = platformCol >= 0;
    const ipoType: "Mainboard" | "SME" = isSme ? "SME" : "Mainboard";

    // Resolve columns by header text — not by fixed index
    const nameCol  = colIdx(headers, "Company", "IPO");
    const dateCol  = colIdx(headers, "IPO Date", "Date");
    const sizeCol  = colIdx(headers, "IPO Size", "Size");
    const priceCol = colIdx(headers, "Price Band", "IPO Price");

    if (nameCol < 0 || dateCol < 0) return; // can't parse without essential columns

    $(table).find("tr").each((_ri, row) => {
      const cells: string[] = [];
      $(row).find("td").each((_ci, td) => { cells.push($(td).text().replace(/\s+/g, " ").trim()); });
      if (cells.length < 2) return; // skip header rows or empty rows

      const name = cells[nameCol]?.trim() ?? "";
      if (name.length < 2) return;

      const rawDate = cells[dateCol]?.trim() ?? "";

      // Skip rows where date is just a year ("2026") — speculative rows
      if (/^\d{4}$/.test(rawDate)) return;

      const { openDate, closeDate } = parseDateRange(rawDate);
      if (openDate === "TBA" && closeDate === "TBA") return; // couldn't parse — skip

      const rawPrice               = priceCol >= 0 ? (cells[priceCol] ?? "") : "";
      const { priceBand } = parsePrice(rawPrice);
      const issueSize              = sizeCol >= 0 ? (cells[sizeCol] ?? "").trim() : "";

      const exchange: "NSE" | "BSE" =
        isSme && platformCol >= 0
          ? parsePlatform(cells[platformCol] ?? "")
          : "NSE";

      const id          = makeId(name, isSme ? "sme" : undefined);
      const logoColor   = assignLogo();
      const logoInitial = name.charAt(0).toUpperCase();

      results.push({
        id,
        name,
        symbol: "",
        type: ipoType,
        exchange,
        priceBand,
        lotSize: 0,
        issueSize,
        openDate,
        closeDate,
        allotmentDate: "TBA",
        listingDate: "TBA",
        status: "upcoming",   // ipoAggregator will recompute from real dates
        logoColor,
        logoInitial,
        industry: "",
        rating: 0,
        retail: 0,
        qib: 0,
        nii: 0,
        total: 0,
        gmp: 0,
        gmpPercent: 0,
      });
    });
  });

  return results;
}

// ─── Parse /sme-ipo/ (historical/listed SME IPOs) ────────────────────────────

function parseSmePage(html: string): LiveIpo[] {
  const $ = load(html);
  const results: LiveIpo[] = [];

  $("table").each((_ti, table) => {
    const headers: string[] = [];
    $(table).find("th").each((_hi, th) => { headers.push($(th).text().trim()); });
    if (headers.length === 0) return;

    // Must have at least Open Date + Close Date to be the SME historical table
    const openDateCol  = colIdx(headers, "Open Date");
    const closeDateCol = colIdx(headers, "Close Date");
    if (openDateCol < 0 || closeDateCol < 0) return;

    const nameCol      = colIdx(headers, "Company Name", "Company", "IPO");
    const sizeCol      = colIdx(headers, "IPO Size", "Size");
    const priceCol     = colIdx(headers, "Price Band");
    const gmpCol       = colIdx(headers, "GMP");
    const listPriceCol = colIdx(headers, "Listing Price");

    if (nameCol < 0) return;

    $(table).find("tr").each((_ri, row) => {
      const cells: string[] = [];
      $(row).find("td").each((_ci, td) => { cells.push($(td).text().replace(/\s+/g, " ").trim()); });
      if (cells.length < 3) return;

      const name = cells[nameCol]?.trim() ?? "";
      if (name.length < 2) return;

      const openDate  = parseFullDate(cells[openDateCol]);
      const closeDate = parseFullDate(cells[closeDateCol]);
      if (openDate === "TBA" && closeDate === "TBA") return;

      const rawPrice              = priceCol >= 0 ? (cells[priceCol] ?? "") : "";
      const { priceBand, issuePrice } = parsePrice(rawPrice);

      const rawGmp              = gmpCol >= 0 ? (cells[gmpCol] ?? "") : "";
      const { gmp, gmpPercent } = parseGmp(rawGmp, issuePrice);

      // If a Listing Price cell exists and is non-empty, the IPO has listed.
      const rawListPrice = listPriceCol >= 0 ? (cells[listPriceCol] ?? "").trim() : "";
      const hasListingData = rawListPrice !== "" && rawListPrice !== "-" && rawListPrice !== "—";

      // Estimate listing date as closeDate + 6 days (NSE/BSE T+6 settlement).
      // This makes ipoAggregator's computeStatus correctly return "listed".
      const listingDate = hasListingData ? addDaysToDisplayDate(closeDate, 6) : "TBA";

      const rawSize   = sizeCol >= 0 ? (cells[sizeCol] ?? "").trim() : "";
      // sme-ipo size column is already "₹36.89" (Cr implied by column header)
      const issueSize = rawSize && rawSize !== "-"
        ? (rawSize.includes("Cr") ? rawSize : `${rawSize} Cr.`)
        : "";

      const id          = makeId(name, "sme");
      const logoColor   = assignLogo();
      const logoInitial = name.charAt(0).toUpperCase();

      results.push({
        id,
        name,
        symbol: "",
        type: "SME",
        exchange: "NSE",      // exchange not in this table; NSE is the dominant SME exchange
        priceBand,
        lotSize: 0,
        issueSize,
        openDate,
        closeDate,
        allotmentDate: "TBA",
        listingDate,
        status: hasListingData ? "listed" : "closed", // ipoAggregator recomputes anyway
        logoColor,
        logoInitial,
        industry: "",
        rating: 0,
        retail: 0,
        qib: 0,
        nii: 0,
        total: 0,
        gmp,
        gmpPercent,
      });
    });
  });

  return results;
}

// ─── Main export ──────────────────────────────────────────────────────────────

export async function collectIpoWatch(): Promise<LiveIpo[]> {
  logger.info("ipowatchCollector: fetching upcoming-ipo + sme-ipo");

  const [upcomingResult, smeResult] = await Promise.allSettled([
    fetchPage("/upcoming-ipo/"),
    fetchPage("/sme-ipo/"),
  ]);

  const results: LiveIpo[] = [];

  // Parse upcoming-ipo (Mainboard Table 0 + SME Table 1)
  if (upcomingResult.status === "fulfilled" && upcomingResult.value) {
    try {
      const ipos = parseUpcomingPage(upcomingResult.value);
      results.push(...ipos);
      const mb  = ipos.filter(i => i.type === "Mainboard").length;
      const sme = ipos.filter(i => i.type === "SME").length;
      logger.info({ mainboard: mb, sme, total: ipos.length }, "ipowatchCollector: upcoming-ipo parsed");
    } catch (err) {
      logger.warn({ err }, "ipowatchCollector: upcoming-ipo parse error");
    }
  } else {
    logger.warn("ipowatchCollector: upcoming-ipo fetch failed");
  }

  // Parse sme-ipo (historical listed SME IPOs) — merge, deduplicating by id
  if (smeResult.status === "fulfilled" && smeResult.value) {
    try {
      const historicalSme = parseSmePage(smeResult.value);
      const existingIds   = new Set(results.map(r => r.id));
      const newEntries    = historicalSme.filter(r => !existingIds.has(r.id));
      results.push(...newEntries);
      logger.info({ added: newEntries.length, total: historicalSme.length }, "ipowatchCollector: sme-ipo parsed");
    } catch (err) {
      logger.warn({ err }, "ipowatchCollector: sme-ipo parse error");
    }
  } else {
    logger.warn("ipowatchCollector: sme-ipo fetch failed");
  }

  const mb  = results.filter(i => i.type === "Mainboard").length;
  const sme = results.filter(i => i.type === "SME").length;
  logger.info({ mainboard: mb, sme, total: results.length }, "ipowatchCollector: done");
  return results;
}
