import { parseIpoDate as strictIssueDate } from "../lib/ipoDateUtils";
/**
 * iposmartCollector.ts
 *
 * Scrapes https://www.iposmart.in/sme-ipo/ for SME-specific Indian IPO data.
 *
 * ALL entries from this source are tagged type="SME".
 * All cheerio parsing is wrapped in try/catch — returns [] gracefully on any error.
 */

import { load } from "cheerio";
import { logger } from "../lib/logger";
import { retryFetch } from "../lib/retryFetch";
import type { LiveIpo } from "./liveIpoCollector";

const BASE = "https://www.iposmart.in";

const FETCH_HEADERS = {
  "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept":          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-IN,en;q=0.9",
  "Referer":         "https://www.iposmart.in/",
  "Cache-Control":   "no-cache",
};

const TIMEOUT_MS = 15000;

// ─── Logo helpers ─────────────────────────────────────────────────────────────

const LOGO_COLORS = [
  "#F59E0B","#EC4899","#0EA5E9","#16A34A","#8B5CF6",
  "#0F766E","#DC2626","#7C3AED","#1E3A8A","#EF4444",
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
  if (!s || s === "-" || s === "—" || s.toLowerCase() === "n/a") return "TBA";
  if (/^[A-Za-z]{3}\s+\d{1,2},?\s+\d{4}$/.test(s)) return s;
  const m1 = s.match(/^(\d{1,2})[-/\s]([A-Za-z]+)[-/\s,]?\s*(\d{4})$/);
  if (m1) {
    const mon = MONTH_MAP[m1[2].toLowerCase()];
    if (mon !== undefined) {
      return new Date(parseInt(m1[3]), mon, parseInt(m1[1]))
        .toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    }
  }
  const m2 = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m2) {
    const mon = MONTH_MAP[m2[1].toLowerCase()];
    if (mon !== undefined) {
      return new Date(parseInt(m2[3]), mon, parseInt(m2[2]))
        .toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    }
  }
  const m3 = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m3) {
    return new Date(parseInt(m3[1]), parseInt(m3[2]) - 1, parseInt(m3[3]))
      .toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }
  return s;
}

function parseDateStr(s: string): Date | null { return strictIssueDate(s); }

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
  if (!s || s === "-" || s.toLowerCase() === "n/a") return 0;
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function parsePrice(raw: string | undefined | null): { priceBand: string; issuePrice: number } {
  if (!raw) return { priceBand: "TBA", issuePrice: 0 };
  const s = raw.replace(/[₹\s]/g, "").trim();
  if (!s || s === "-" || s.toLowerCase() === "n/a" || s.includes("[.]") || s.includes("[ . ]") || s.toLowerCase() === "tba") return { priceBand: "TBA", issuePrice: 0 };
  const parts = s.split(/[-–]/);
  if (parts.length >= 2) {
    const lo = parseFloat(parts[0].replace(/,/g, ""));
    const hi = parseFloat(parts[parts.length - 1].replace(/,/g, ""));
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
  if (!raw || raw === "-" || raw.toLowerCase() === "n/a" || raw.includes("[.]") || raw.includes("[ . ]") || raw.toLowerCase() === "tba") return "TBA";
  const s = raw.trim();
  if (s.includes("Cr") || s.includes("₹")) return s;
  const n = parseFloat(s.replace(/[,₹\s]/g, ""));
  if (!isNaN(n) && n > 0) return `₹${n} Cr`;
  return s || "TBA";
}

function makeId(name: string): string {
  return ("sme-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "")).slice(0, 30);
}

function findColIdx(headers: string[], keywords: string[]): number {
  const lower = headers.map((h) => h.toLowerCase().replace(/\s+/g, " "));
  for (const kw of keywords) {
    const idx = lower.findIndex((h) => h.includes(kw.toLowerCase()));
    if (idx >= 0) return idx;
  }
  return -1;
}

import dns from "node:dns/promises";

let iposmartDnsFailureTime = 0;
const DNS_CIRCUIT_BREAKER_TTL_MS = 60 * 60 * 1000; // 1 hour

async function isIposmartReachable(): Promise<boolean> {
  const now = Date.now();
  if (now - iposmartDnsFailureTime < DNS_CIRCUIT_BREAKER_TTL_MS) {
    return false;
  }
  try {
    await dns.lookup("www.iposmart.in");
    return true;
  } catch {
    iposmartDnsFailureTime = now;
    return false;
  }
}

// ─── Main scraper ─────────────────────────────────────────────────────────────

export async function collectIpoSmart(): Promise<LiveIpo[]> {
  const start = Date.now();
  if (!(await isIposmartReachable())) {
    logger.info("iposmartCollector: domain www.iposmart.in is unresolvable (circuit breaker active, skipping)");
    return [];
  }
  logger.info("iposmartCollector: fetching SME IPO page");

  let html: string;
  try {
    const res = await retryFetch(`${BASE}/sme-ipo/`, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "iposmartCollector: non-200 response");
      return [];
    }
    html = await res.text();
  } catch (err) {
    logger.warn({ err }, "iposmartCollector: fetch failed");
    return [];
  }

  const ipos: LiveIpo[] = [];

  try {
    const $ = load(html);

    $("table").each((_ti, table) => {
      try {
        const headers: string[] = [];
        $(table).find("thead th, thead td, tr:first-child th, tr:first-child td").each((_i, el) => {
          headers.push($(el).text().replace(/\s+/g, " ").trim());
        });
        if (headers.length < 2) return;

        const iName    = findColIdx(headers, ["company", "name", "ipo"]);
        if (iName < 0) return;

        const iOpen    = findColIdx(headers, ["open"]);
        const iClose   = findColIdx(headers, ["close"]);
        const iListing = findColIdx(headers, ["listing"]);
        const iPrice   = findColIdx(headers, ["price"]);
        const iLot     = findColIdx(headers, ["lot"]);
        const iSize    = findColIdx(headers, ["size"]);
        const iGmp     = findColIdx(headers, ["gmp", "grey"]);
        const iRetail  = findColIdx(headers, ["retail", "rii"]);
        const iQib     = findColIdx(headers, ["qib"]);
        const iNii     = findColIdx(headers, ["nii", "hni"]);
        const iTotal   = findColIdx(headers, ["total", "overall"]);
        const iExch    = findColIdx(headers, ["exchange", "nse", "bse"]);

        $(table).find("tbody tr, tr").each((_ri, row) => {
          try {
            const cells: string[] = [];
            $(row).find("td").each((_ci, cell) => {
              cells.push($(cell).text().replace(/\s+/g, " ").trim());
            });
            if (cells.length < 2) return;

            const name = iName >= 0 ? cells[iName] : cells[0];
            if (!name || name.length < 2) return;
            if (name.toLowerCase() === "company name" || name.toLowerCase() === "company") return;

            const rawExch   = (iExch >= 0 ? cells[iExch] : "").toUpperCase();
            const exchange: "NSE" | "BSE" = rawExch.includes("BSE") && !rawExch.includes("NSE") ? "BSE" : "NSE";
            const openDate    = toDisplayDate(iOpen    >= 0 ? cells[iOpen]    : undefined);
            const closeDate   = toDisplayDate(iClose   >= 0 ? cells[iClose]   : undefined);
            const listingDate = toDisplayDate(iListing >= 0 ? cells[iListing] : undefined);
            const { priceBand, issuePrice } = parsePrice(iPrice >= 0 ? cells[iPrice] : undefined);
            const lotSize   = parseLotSize(iLot   >= 0 ? cells[iLot]   : undefined);
            const issueSize = parseIssueSize(iSize >= 0 ? cells[iSize] : undefined);
            const gmp       = parseGmp(iGmp   >= 0 ? cells[iGmp]   : undefined);
            const retail    = parseSubscription(iRetail >= 0 ? cells[iRetail] : undefined);
            const qib       = parseSubscription(iQib    >= 0 ? cells[iQib]    : undefined);
            const nii       = parseSubscription(iNii    >= 0 ? cells[iNii]    : undefined);
            const total     = parseSubscription(iTotal  >= 0 ? cells[iTotal]  : undefined) || Math.max(retail, qib, nii);
            const gmpPct    = issuePrice > 0 ? Math.round((gmp / issuePrice) * 10000) / 100 : 0;
            const logo      = assignLogo(name);
            const status    = computeStatus(openDate, closeDate, listingDate);

            ipos.push({
              id:            makeId(name),
              name,
              symbol:        name.split(" ")[0].toUpperCase().slice(0, 8),
              type:          "SME",
              exchange,
              priceBand,
              lotSize,
              issueSize,
              openDate,
              closeDate,
              allotmentDate: "TBA",
              listingDate,
              status,
              logoColor:     logo.logoColor,
              logoInitial:   logo.logoInitial,
              industry:      "—",
              rating:        3,
              retail,
              qib,
              nii,
              total,
              gmp,
              gmpPercent:    gmpPct,
            });
          } catch { /* skip bad row */ }
        });
      } catch { /* skip bad table */ }
    });
  } catch (err) {
    logger.warn({ err }, "iposmartCollector: cheerio parse failed");
    return [];
  }

  logger.info(
    { count: ipos.length, durationMs: Date.now() - start },
    "iposmartCollector: complete",
  );
  return ipos;
}
