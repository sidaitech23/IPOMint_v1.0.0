/**
 * ipowatchCollector.ts
 *
 * Scrapes https://ipowatch.in for live Indian IPO data.
 *
 * Pages scraped:
 *   - /ipo-subscription-status-live/  (open/closed IPOs with subscription)
 *   - /upcoming-ipo/                  (upcoming IPOs)
 *
 * IPO Watch is a legitimate Indian financial portal that does NOT implement
 * aggressive bot-protection against cloud server IPs (unlike NSE/BSE/Groww).
 * Browser-like headers are sent as a courtesy.
 *
 * ALL cheerio parsing is wrapped in try/catch — returns [] gracefully on
 * any HTML-structure change or network failure.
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

// ─── Shared logo helpers ──────────────────────────────────────────────────────

const LOGO_COLORS = [
  "#0EA5E9","#8B5CF6","#EC4899","#F59E0B","#16A34A",
  "#DC2626","#1E3A8A","#0F766E","#7C3AED","#EF4444",
];

let logoIdx = 0;
function assignLogo(name: string) {
  const color = LOGO_COLORS[logoIdx % LOGO_COLORS.length];
  logoIdx++;
  return { logoColor: color, logoInitial: name.charAt(0).toUpperCase() };
}

// ─── Parse helpers ────────────────────────────────────────────────────────────

const MONTH_MAP: Record<string, number> = {
  jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11,
  january:0,february:1,march:2,april:3,june:5,july:6,august:7,
  september:8,october:9,november:10,december:11,
};

function toDisplayDate(raw: string | undefined | null): string {
  if (!raw) return "TBA";
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s || s === "-" || s === "—" || s.toLowerCase() === "n/a" || s.toLowerCase() === "tba") return "TBA";
  // Already formatted nicely: "Jun 26, 2026"
  if (/^[A-Za-z]{3}\s+\d{1,2},?\s+\d{4}$/.test(s)) return s;
  // DD-MMM-YYYY or DD/MMM/YYYY
  const m1 = s.match(/^(\d{1,2})[-/\s]([A-Za-z]+)[-/\s,]?\s*(\d{4})$/);
  if (m1) {
    const mon = MONTH_MAP[m1[2].toLowerCase()];
    if (mon !== undefined) {
      const d = new Date(parseInt(m1[3]), mon, parseInt(m1[1]));
      return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    }
  }
  // MMM DD, YYYY
  const m2 = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m2) {
    const mon = MONTH_MAP[m2[1].toLowerCase()];
    if (mon !== undefined) {
      const d = new Date(parseInt(m2[3]), mon, parseInt(m2[2]));
      return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    }
  }
  // YYYY-MM-DD
  const m3 = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m3) {
    const d = new Date(parseInt(m3[1]), parseInt(m3[2]) - 1, parseInt(m3[3]));
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }
  return s; // return as-is if unrecognized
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

function parseSubscription(raw: string | undefined | null): number {
  if (!raw) return 0;
  const s = raw.replace(/[₹,%\s]/g, "").replace(/x$/i, "");
  if (!s || s === "-" || s.toLowerCase() === "n/a") return 0;
  const n = parseFloat(s.replace(/,/g, ""));
  return isNaN(n) ? 0 : Math.round(n * 100) / 100;
}

function parseGmp(raw: string | undefined | null): number {
  if (!raw) return 0;
  const s = raw.replace(/[₹\s,]/g, "").trim();
  if (!s || s === "-" || s.toLowerCase() === "n/a" || s === "0") return 0;
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function parsePrice(raw: string | undefined | null): { priceBand: string; issuePrice: number } {
  if (!raw) return { priceBand: "TBA", issuePrice: 0 };
  const s = raw.replace(/[₹\s]/g, "").trim();
  if (!s || s === "-" || s.toLowerCase() === "n/a") return { priceBand: "TBA", issuePrice: 0 };
  const rangeParts = s.split(/[-–]/);
  if (rangeParts.length >= 2) {
    const lo = parseFloat(rangeParts[0].replace(/,/g, ""));
    const hi = parseFloat(rangeParts[rangeParts.length - 1].replace(/,/g, ""));
    if (!isNaN(lo) && !isNaN(hi) && lo > 0 && hi > 0) {
      return { priceBand: `₹${Math.round(lo)} – ${Math.round(hi)}`, issuePrice: hi };
    }
  }
  const single = parseFloat(s.replace(/,/g, ""));
  if (!isNaN(single) && single > 0) return { priceBand: `₹${Math.round(single)}`, issuePrice: single };
  return { priceBand: raw.trim(), issuePrice: 0 };
}

function parseLotSize(raw: string | undefined | null): number {
  if (!raw) return 0;
  const n = parseInt(raw.replace(/[,\s]/g, ""));
  return isNaN(n) ? 0 : n;
}

function parseIssueSize(raw: string | undefined | null): string {
  if (!raw || raw === "-" || raw.toLowerCase() === "n/a") return "TBA";
  const s = raw.trim();
  if (s.includes("Cr") || s.includes("₹")) return s;
  const n = parseFloat(s.replace(/[,₹\s]/g, ""));
  if (!isNaN(n) && n > 0) return `₹${n} Cr`;
  return s || "TBA";
}

function makeId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28);
}

// ─── Column index finder ──────────────────────────────────────────────────────

function findColIdx(headers: string[], keywords: string[]): number {
  const lower = headers.map((h) => h.toLowerCase().replace(/\s+/g, " "));
  for (const kw of keywords) {
    const idx = lower.findIndex((h) => h.includes(kw.toLowerCase()));
    if (idx >= 0) return idx;
  }
  return -1;
}

// ─── Parse a single HTML table ────────────────────────────────────────────────

interface ParsedTableRow {
  name: string;
  openDate: string;
  closeDate: string;
  listingDate: string;
  priceBand: string;
  issuePrice: number;
  lotSize: number;
  issueSize: string;
  gmp: number;
  retail: number;
  qib: number;
  nii: number;
  total: number;
  isSme: boolean;
  exchange: "NSE" | "BSE";
}

function parseTable(html: string, defaultSme = false): ParsedTableRow[] {
  const $ = load(html);
  const rows: ParsedTableRow[] = [];

  $("table").each((_ti, table) => {
    try {
      const headerCells: string[] = [];
      $(table).find("thead th, thead td, tr:first-child th, tr:first-child td").each((_i, el) => {
        headerCells.push($(el).text().replace(/\s+/g, " ").trim());
      });

      if (headerCells.length < 2) return; // not a data table

      const iName    = findColIdx(headerCells, ["company", "name", "ipo name"]);
      if (iName < 0) return; // can't identify rows without a name column

      const iOpen    = findColIdx(headerCells, ["open date", "open"]);
      const iClose   = findColIdx(headerCells, ["close date", "close"]);
      const iListing = findColIdx(headerCells, ["listing date", "listing"]);
      const iPrice   = findColIdx(headerCells, ["price", "issue price", "price band"]);
      const iLot     = findColIdx(headerCells, ["lot size", "lot"]);
      const iSize    = findColIdx(headerCells, ["issue size", "ipo size", "size"]);
      const iGmp     = findColIdx(headerCells, ["gmp", "grey market", "grey"]);
      const iRetail  = findColIdx(headerCells, ["retail", "rii"]);
      const iQib     = findColIdx(headerCells, ["qib"]);
      const iNii     = findColIdx(headerCells, ["nii", "hni"]);
      const iTotal   = findColIdx(headerCells, ["total", "overall", "subscription"]);
      const iType    = findColIdx(headerCells, ["type", "board"]);
      const iExch    = findColIdx(headerCells, ["exchange", "nse", "bse"]);

      $(table).find("tbody tr, tr").each((_ri, row) => {
        try {
          const cells: string[] = [];
          $(row).find("td").each((_ci, cell) => {
            cells.push($(cell).text().replace(/\s+/g, " ").trim());
          });

          if (cells.length < 2) return; // header or empty row
          const name = iName >= 0 ? cells[iName] : cells[0];
          if (!name || name.length < 2 || name.toLowerCase() === "company name") return;

          const rawType = (iType >= 0 ? cells[iType] : "").toLowerCase();
          const isSme   = defaultSme || rawType.includes("sme") || rawType.includes("small");

          const rawExch = (iExch >= 0 ? cells[iExch] : "").toUpperCase();
          const exchange: "NSE" | "BSE" = rawExch.includes("BSE") && !rawExch.includes("NSE") ? "BSE" : "NSE";

          const openDate    = toDisplayDate(iOpen    >= 0 ? cells[iOpen]    : undefined);
          const closeDate   = toDisplayDate(iClose   >= 0 ? cells[iClose]   : undefined);
          const listingDate = toDisplayDate(iListing >= 0 ? cells[iListing] : undefined);

          const { priceBand, issuePrice } = parsePrice(iPrice >= 0 ? cells[iPrice] : undefined);
          const lotSize  = parseLotSize(iLot  >= 0 ? cells[iLot]  : undefined);
          const issueSize = parseIssueSize(iSize >= 0 ? cells[iSize] : undefined);
          const gmp       = parseGmp(iGmp    >= 0 ? cells[iGmp]    : undefined);
          const retail    = parseSubscription(iRetail >= 0 ? cells[iRetail] : undefined);
          const qib       = parseSubscription(iQib    >= 0 ? cells[iQib]    : undefined);
          const nii       = parseSubscription(iNii    >= 0 ? cells[iNii]    : undefined);
          const total     = parseSubscription(iTotal  >= 0 ? cells[iTotal]  : undefined) ||
                            Math.max(retail, qib, nii);

          rows.push({ name, openDate, closeDate, listingDate, priceBand, issuePrice, lotSize, issueSize, gmp, retail, qib, nii, total, isSme, exchange });
        } catch { /* skip bad row */ }
      });
    } catch { /* skip bad table */ }
  });

  return rows;
}

// ─── Convert parsed rows → LiveIpo ───────────────────────────────────────────

function rowsToLiveIpos(rows: ParsedTableRow[]): LiveIpo[] {
  return rows
    .filter((r) => r.name && r.name.length > 1)
    .map((r) => {
      const logo        = assignLogo(r.name);
      const gmpPercent  = r.issuePrice > 0 ? Math.round((r.gmp / r.issuePrice) * 10000) / 100 : 0;
      const status      = computeStatus(r.openDate, r.closeDate, r.listingDate);
      return {
        id:            makeId(r.name),
        name:          r.name,
        symbol:        r.name.split(" ")[0].toUpperCase().slice(0, 8),
        type:          r.isSme ? ("SME" as const) : ("Mainboard" as const),
        exchange:      r.exchange,
        priceBand:     r.priceBand,
        lotSize:       r.lotSize,
        issueSize:     r.issueSize,
        openDate:      r.openDate,
        closeDate:     r.closeDate,
        allotmentDate: "TBA",
        listingDate:   r.listingDate,
        status,
        logoColor:     logo.logoColor,
        logoInitial:   logo.logoInitial,
        industry:      "—",
        rating:        3,
        retail:        r.retail,
        qib:           r.qib,
        nii:           r.nii,
        total:         r.total,
        gmp:           r.gmp,
        gmpPercent,
      };
    });
}

// ─── Page fetchers ────────────────────────────────────────────────────────────

async function fetchPage(url: string): Promise<string | null> {
  try {
    const res = await retryFetch(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      logger.warn({ url, status: res.status }, "ipowatchCollector: non-200");
      return null;
    }
    return await res.text();
  } catch (err) {
    logger.warn({ url, err }, "ipowatchCollector: fetch error");
    return null;
  }
}

// ─── Main export ──────────────────────────────────────────────────────────────

export async function collectIpoWatch(): Promise<LiveIpo[]> {
  logger.info("ipowatchCollector: fetching live + upcoming pages");
  const start = Date.now();
  const results: LiveIpo[] = [];

  // Page 1: live subscription status (open + recently closed IPOs)
  try {
    const html = await fetchPage(`${BASE}/ipo-subscription-status-live/`);
    if (html) {
      const rows = parseTable(html, false);
      const ipos = rowsToLiveIpos(rows);
      logger.info({ count: ipos.length }, "ipowatchCollector: subscription-status page parsed");
      results.push(...ipos);
    }
  } catch (err) {
    logger.warn({ err }, "ipowatchCollector: subscription-status page failed");
  }

  // Page 2: upcoming IPOs
  try {
    const html = await fetchPage(`${BASE}/upcoming-ipo/`);
    if (html) {
      const rows = parseTable(html, false);
      const ipos = rowsToLiveIpos(rows);
      const existingIds = new Set(results.map((r) => r.id));
      const newIpos = ipos.filter((i) => !existingIds.has(i.id));
      logger.info({ count: newIpos.length }, "ipowatchCollector: upcoming-ipo page parsed");
      results.push(...newIpos);
    }
  } catch (err) {
    logger.warn({ err }, "ipowatchCollector: upcoming-ipo page failed");
  }

  logger.info(
    { total: results.length, durationMs: Date.now() - start },
    "ipowatchCollector: complete",
  );
  return results;
}
