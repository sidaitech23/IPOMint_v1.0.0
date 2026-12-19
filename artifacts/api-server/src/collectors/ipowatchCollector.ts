/**
 * ipowatchCollector.ts
 *
 * Scrapes & ingests live Indian IPO data from https://ipowatch.in.
 * Supports:
 *   1. Modern JSON REST API endpoints (/api/ipo/GetIpoListing and /api/ipo/GetAllIpoListing)
 *   2. Resilient fallback to HTML parsing if API endpoints are unavailable
 *
 * Column detection uses colIdx() — matches by header text, NOT fixed position.
 * Returns [] gracefully on any network or parsing error.
 */

import { load } from "cheerio";
import { logger } from "../lib/logger";
import { retryFetch } from "../lib/retryFetch";
import type { LiveIpo } from "./liveIpoCollector";
import { parseIpoDate, formatIpoDate, computeLiveStatus } from "../lib/ipoDateUtils";

const BASE = "https://ipowatch.in";

const FETCH_HEADERS = {
  "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept":          "application/json, text/html, application/xhtml+xml, */*",
  "Accept-Language": "en-IN,en;q=0.9",
  "Referer":         "https://ipowatch.in/",
  "Cache-Control":   "no-cache",
};

const TIMEOUT_MS = 15000;

// ─── Logo helpers ─────────────────────────────────────────────────────────────

const LOGO_COLORS = [
  "#16A34A","#0EA5E9","#7C3AED","#DC2626","#EA580C",
  "#0891B2","#65A30D","#D97706","#DB2777","#0F766E",
];

function logoColorFor(name: string): string {
  return LOGO_COLORS[name.charCodeAt(0) % LOGO_COLORS.length];
}

// ─── Parse helpers ────────────────────────────────────────────────────────────

const MONTH_MAP: Record<string, number> = {
  jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, oct:9, nov:10, dec:11,
  january:0, february:1, march:2, april:3, june:5, july:6, august:7,
  september:8, october:9, november:10, december:11,
};

function colIdx(headers: string[], ...keywords: string[]): number {
  for (const kw of keywords) {
    const i = headers.findIndex(h => h.toLowerCase().includes(kw.toLowerCase()));
    if (i >= 0) return i;
  }
  return -1;
}

function parseDateRange(raw: string): { openDate: string; closeDate: string } {
  if (!raw || raw === "-" || raw.toUpperCase() === "TBA") {
    return { openDate: "TBA", closeDate: "TBA" };
  }

  // Check for explicit year: "13-16 Jan 2026"
  const mWithYear = raw.trim().match(/^(\d{1,2})-(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (mWithYear) {
    const startDay = parseInt(mWithYear[1], 10);
    const endDay = parseInt(mWithYear[2], 10);
    const monthKey = mWithYear[3].toLowerCase().slice(0, 3);
    const endMonthIdx = MONTH_MAP[monthKey];
    const explicitYear = parseInt(mWithYear[4], 10);
    if (endMonthIdx !== undefined) {
      let startMonthIdx = endMonthIdx;
      let startYear = explicitYear;
      if (startDay > endDay) {
        startMonthIdx = endMonthIdx === 0 ? 11 : endMonthIdx - 1;
        startYear = endMonthIdx === 0 ? explicitYear - 1 : explicitYear;
      }
      return {
        openDate: formatIpoDate(new Date(startYear, startMonthIdx, startDay)),
        closeDate: formatIpoDate(new Date(explicitYear, endMonthIdx, endDay)),
      };
    }
  }

  // A yearless calendar row is ambiguous: it may be an archived issue.
  // Never infer an offering year from the ingestion clock. The caller skips
  // unresolved rows; an explicit-year detail/API source must resolve them.
  return { openDate: "TBA", closeDate: "TBA" };
}

function parseFullDate(raw: string | undefined | null): string {
  return formatIpoDate(parseIpoDate(raw));
}

function addDaysToDisplayDate(displayDate: string, n: number): string {
  const d = parseIpoDate(displayDate);
  if (!d) return "TBA";
  d.setDate(d.getDate() + n);
  return formatIpoDate(d);
}

function parsePrice(raw: string): { priceBand: string; issuePrice: number } {
  const s = (raw ?? "").trim();
  if (!s || s === "-" || s.toUpperCase() === "TBA" || s.toUpperCase() === "N/A" || s.includes("[.]") || s.includes("[ . ]")) {
    return { priceBand: "TBA", issuePrice: 0 };
  }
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

function parseGmp(raw: string, issuePrice: number): { gmp: number | null; gmpPercent: number | null } {
  const s = (raw ?? "").replace(/[₹\s,]/g, "").trim();
  if (!s || s === "-" || s === "—" || s.toUpperCase() === "TBA" || s.toUpperCase() === "N/A") {
    return { gmp: null, gmpPercent: null };
  }
  const v = parseFloat(s);
  if (isNaN(v)) return { gmp: null, gmpPercent: null };
  const pct = issuePrice > 0 ? parseFloat(((v / issuePrice) * 100).toFixed(2)) : null;
  return { gmp: v, gmpPercent: pct };
}

function parsePlatform(raw: string): "NSE" | "BSE" {
  return (raw || "").toUpperCase().includes("BSE") ? "BSE" : "NSE";
}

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

// ─── JSON API Collector ───────────────────────────────────────────────────────

interface ApiIpoItem {
  id?: number | string;
  name?: string;
  ipoName?: string;
  slug?: string;
  ipoSlug?: string;
  type?: string;
  ipoType?: string;
  issueStatus?: string;
  sector?: string;
  issuePrice?: number | string;
  priceBand?: string;
  priceBandFrom?: number;
  priceBandTo?: number;
  lotSize?: number | string;
  issueSize?: number | string;
  openDate?: string;
  closeDate?: string;
  allotmentDate?: string;
  listingDate?: string;
  gmp?: number | string;
  ipoGmp?: string;
  listingPrice?: string;
  premiumPct?: number;
  gmpPremium?: number;
  subscription?: number | string;
  logo?: string;
}

function mapApiItemToLiveIpo(item: ApiIpoItem): LiveIpo | null {
  const name = (item.name || item.ipoName || "").trim();
  if (!name || name.length < 2) return null;

  const rawType = (item.type || item.ipoType || "").trim();
  const isSme = rawType.toUpperCase().includes("SME") || rawType.toUpperCase().includes("EMERGE");
  const ipoType: "Mainboard" | "SME" = isSme ? "SME" : "Mainboard";
  const exchange: "NSE" | "BSE" = parsePlatform(rawType);

  // Price Band
  let priceBand = "TBA";
  let issuePriceNum = typeof item.issuePrice === "number" ? item.issuePrice : parseFloat(String(item.issuePrice || "").replace(/[^0-9.]/g, "")) || 0;
  if (item.priceBand && typeof item.priceBand === "string" && item.priceBand.trim()) {
    priceBand = item.priceBand.trim();
  } else if (item.priceBandFrom && item.priceBandTo) {
    priceBand = `₹${item.priceBandFrom} – ₹${item.priceBandTo}`;
    if (!issuePriceNum) issuePriceNum = item.priceBandTo;
  } else if (issuePriceNum > 0) {
    priceBand = `₹${issuePriceNum}`;
  }

  // Lot Size
  let lotSize: number | null = null;
  if (item.lotSize != null) {
    if (typeof item.lotSize === "number") {
      lotSize = item.lotSize > 0 ? item.lotSize : null;
    } else {
      const parsed = parseInt(String(item.lotSize).replace(/[^0-9]/g, ""), 10);
      if (!isNaN(parsed) && parsed > 0) lotSize = parsed;
    }
  }

  // Issue Size
  let issueSize = "TBA";
  if (item.issueSize != null) {
    const rawSize = String(item.issueSize).trim();
    if (rawSize && rawSize !== "-" && rawSize !== "0") {
      if (typeof item.issueSize === "number" && item.issueSize > 100000) {
        // Raw amount in INR: convert to Cr
        const cr = (item.issueSize / 10000000).toFixed(2);
        issueSize = `₹${cr} Cr`;
      } else if (rawSize.includes("Cr")) {
        issueSize = rawSize.startsWith("₹") ? rawSize : `₹${rawSize}`;
      } else {
        issueSize = `₹${rawSize} Cr`;
      }
    }
  }

  // Dates
  const openDate = parseFullDate(item.openDate);
  const closeDate = parseFullDate(item.closeDate);
  const allotmentDate = parseFullDate(item.allotmentDate);
  const listingDate = parseFullDate(item.listingDate);

  const status = computeLiveStatus(openDate, closeDate, listingDate);

  // GMP
  let gmp: number | null = null;
  let gmpPercent: number | null = null;
  if (item.gmp != null) {
    const parsedGmp = typeof item.gmp === "number" ? item.gmp : parseFloat(String(item.gmp).replace(/[^0-9.-]/g, ""));
    if (!isNaN(parsedGmp)) {
      gmp = parsedGmp;
      if (item.premiumPct != null) {
        gmpPercent = Number(item.premiumPct);
      } else if (item.gmpPremium != null) {
        gmpPercent = Number(item.gmpPremium);
      } else if (issuePriceNum > 0) {
        gmpPercent = parseFloat(((parsedGmp / issuePriceNum) * 100).toFixed(2));
      }
    }
  } else if (item.ipoGmp) {
    const parsed = parseGmp(item.ipoGmp, issuePriceNum);
    gmp = parsed.gmp;
    gmpPercent = parsed.gmpPercent;
  }

  // Subscription
  let totalSub: number | null = null;
  if (item.subscription != null) {
    const s = typeof item.subscription === "number" ? item.subscription : parseFloat(String(item.subscription).replace(/[^0-9.]/g, ""));
    if (!isNaN(s) && s > 0) totalSub = s;
  }

  const id = makeId(name, isSme ? "sme" : undefined);
  const logoColor = logoColorFor(name);
  const logoInitial = name.charAt(0).toUpperCase();

  // Official logo from provider
  let logoUrl: string | null = null;
  if (item.logo && typeof item.logo === "string" && item.logo.startsWith("http")) {
    logoUrl = item.logo.trim();
  }

  return {
    id,
    name,
    symbol: "",
    type: ipoType,
    exchange,
    priceBand,
    lotSize,
    issueSize,
    openDate,
    closeDate,
    allotmentDate,
    listingDate,
    status,
    logoColor,
    logoInitial,
    industry: item.sector || "—",
    rating: 3,
    retail: null,
    qib: null,
    nii: null,
    total: totalSub,
    gmp,
    gmpPercent,
    logoUrl,
  };
}

async function collectViaJsonApi(): Promise<LiveIpo[]> {
  logger.info("ipowatchCollector: fetching via official JSON REST API");
  const results: LiveIpo[] = [];
  const seenIds = new Set<string>();

  // 1. Current / Upcoming / Active listings
  let activeListingOk = false;
  try {
    const url = `${BASE}/api/ipo/GetIpoListing`;
    const res = await retryFetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(6000) }, 1, 500);
    if (res.ok) {
      activeListingOk = true;
      const json = await res.json() as { status?: number; data?: ApiIpoItem[]; result?: ApiIpoItem[] };
      const items = json.data || json.result || [];
      for (const item of items) {
        const ipo = mapApiItemToLiveIpo(item);
        if (ipo && !seenIds.has(ipo.id)) {
          seenIds.add(ipo.id);
          results.push(ipo);
        }
      }
      logger.info({ count: results.length }, "ipowatchCollector [API]: active listings fetched");
    }
  } catch (err: any) {
    logger.warn({ err: err.message }, "ipowatchCollector [API]: GetIpoListing failed");
  }

  // 2. Only fetch monthly archives if the server is healthy
  if (activeListingOk) {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1; // 1-12
    const targetMonths = [currentMonth];
    if (currentMonth < 12) targetMonths.push(currentMonth + 1);

    for (const m of targetMonths) {
      try {
        const url = `${BASE}/api/ipo/GetAllIpoListing/${m}/${currentYear}`;
        const res = await retryFetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(6000) }, 1, 500);
        if (res.ok) {
          const json = await res.json() as { status?: number; result?: ApiIpoItem[]; data?: ApiIpoItem[] };
          const items = json.result || json.data || [];
          let added = 0;
          for (const item of items) {
            const ipo = mapApiItemToLiveIpo(item);
            if (ipo && !seenIds.has(ipo.id)) {
              seenIds.add(ipo.id);
              results.push(ipo);
              added++;
            }
          }
          if (added > 0) {
            logger.info({ month: m, year: currentYear, added }, "ipowatchCollector [API]: monthly listings added");
          }
        }
      } catch (err: any) {
        logger.debug({ month: m, err: err.message }, "ipowatchCollector [API]: monthly fetch skipped");
      }
    }
  }

  return results;
}

// ─── Legacy HTML Fallback ─────────────────────────────────────────────────────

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

function parseUpcomingPage(html: string): LiveIpo[] {
  const $ = load(html);
  const results: LiveIpo[] = [];

  $("table").each((_ti, table) => {
    const headers: string[] = [];
    $(table).find("th").each((_hi, th) => { headers.push($(th).text().trim()); });
    if (headers.length === 0) return;

    if (colIdx(headers, "DRHP", "RHP") >= 0) return;

    const platformCol = colIdx(headers, "Platform");
    const isSme       = platformCol >= 0;
    const ipoType: "Mainboard" | "SME" = isSme ? "SME" : "Mainboard";

    const nameCol  = colIdx(headers, "Company", "IPO");
    const dateCol  = colIdx(headers, "IPO Date", "Date");
    const sizeCol  = colIdx(headers, "IPO Size", "Size");
    const priceCol = colIdx(headers, "Price Band", "IPO Price");
    const lotCol   = colIdx(headers, "Lot Size", "Lot", "Market Lot");

    if (nameCol < 0 || dateCol < 0) return;

    $(table).find("tr").each((_ri, row) => {
      const cells: string[] = [];
      $(row).find("td").each((_ci, td) => { cells.push($(td).text().replace(/\s+/g, " ").trim()); });
      if (cells.length < 2) return;

      const name = cells[nameCol]?.trim() ?? "";
      if (name.length < 2) return;

      const rawDate = cells[dateCol]?.trim() ?? "";
      if (/^\d{4}$/.test(rawDate)) return;

      const { openDate, closeDate } = parseDateRange(rawDate);
      if (openDate === "TBA" && closeDate === "TBA") return;

      const rawPrice = priceCol >= 0 ? (cells[priceCol] ?? "") : "";
      const { priceBand } = parsePrice(rawPrice);
      const rawSize   = sizeCol >= 0 ? (cells[sizeCol] ?? "").trim() : "";
      const issueSize = rawSize.includes("[.]") || rawSize.includes("[ . ]") || rawSize === "-" || rawSize.toUpperCase() === "TBA" ? "TBA" : rawSize;

      let lotSize: number | null = null;
      if (lotCol >= 0) {
        const rawLot = (cells[lotCol] ?? "").trim();
        const parsedLot = parseInt(rawLot.replace(/[^\d]/g, ""), 10);
        if (!isNaN(parsedLot) && parsedLot > 0) lotSize = parsedLot;
      }

      const exchange: "NSE" | "BSE" = isSme && platformCol >= 0 ? parsePlatform(cells[platformCol] ?? "") : "NSE";
      const id = makeId(name, isSme ? "sme" : undefined);
      const logoColor = logoColorFor(name);
      const logoInitial = name.charAt(0).toUpperCase();

      results.push({
        id,
        name,
        symbol: "",
        type: ipoType,
        exchange,
        priceBand,
        lotSize,
        issueSize,
        openDate,
        closeDate,
        allotmentDate: "TBA",
        listingDate: "TBA",
        status: "upcoming",
        logoColor,
        logoInitial,
        industry: "",
        rating: 0,
        retail: null,
        qib: null,
        nii: null,
        total: null,
        gmp: null,
        gmpPercent: null,
        sourceUrl: `${BASE}/upcoming-ipo/`,
        sourceObservationTime: new Date(),
      });
    });
  });

  return results;
}

// ─── Main export ──────────────────────────────────────────────────────────────

export async function collectIpoWatch(): Promise<LiveIpo[]> {
  logger.info("ipowatchCollector: initiating collection run");

  // Primary: JSON REST API
  try {
    const apiResults = await collectViaJsonApi();
    if (apiResults.length > 0) {
      const mb  = apiResults.filter(i => i.type === "Mainboard").length;
      const sme = apiResults.filter(i => i.type === "SME").length;
      logger.info({ mainboard: mb, sme, total: apiResults.length }, "ipowatchCollector: successfully fetched via JSON API");
      return apiResults;
    }
  } catch (err: any) {
    logger.warn({ err: err.message }, "ipowatchCollector: JSON API threw exception; trying HTML fallback");
  }

  // Fallback: Legacy HTML scraping
  logger.info("ipowatchCollector: falling back to HTML page scraping");
  const upcomingHtml = (await fetchPage("/upcoming-ipo-list")) || (await fetchPage("/upcoming-ipo/"));
  if (upcomingHtml) {
    const results = parseUpcomingPage(upcomingHtml);
    if (results.length > 0) {
      return results;
    }
  }

  return [];
}
