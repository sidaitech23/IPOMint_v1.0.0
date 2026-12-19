/**
 * chittorgarhCollector.ts
 *
 * Scrapes live Indian IPO data from trusted aggregator feeds:
 *   - https://www.investorgain.com/report/live-ipo-gmp/331/
 *   - https://www.chittorgarh.com/ipo/all-ipo-list/
 *
 * Extracts clean, validated fields: name, type, dates, GMP, lot size, issue size, subscription.
 */

import { load } from "cheerio";
import { logger } from "../lib/logger";
import { retryFetch } from "../lib/retryFetch";
import type { LiveIpo } from "./liveIpoCollector";
import { parseIpoDate, formatIpoDate, computeLiveStatus } from "../lib/ipoDateUtils";

const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-IN,en;q=0.9",
  "Cache-Control": "no-cache",
};

const LOGO_COLORS = [
  "#16A34A","#0EA5E9","#7C3AED","#DC2626","#EA580C",
  "#0891B2","#65A30D","#D97706","#DB2777","#0F766E",
];

function logoColorFor(name: string): string {
  return LOGO_COLORS[name.charCodeAt(0) % LOGO_COLORS.length];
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

function parseShortDateWithYear(raw: string): string {
  if (!raw || raw === "-" || raw.toUpperCase() === "TBA") return "TBA";
  const clean = raw.split("GMP")[0].trim();

  // If the date has an explicit 4-digit year, parse it
  const d = parseIpoDate(clean);
  if (d) {
    return formatIpoDate(d);
  }

  // A yearless calendar date (e.g. "29-Oct", "5-Nov") is ambiguous.
  // Never infer an offering year from the ingestion clock or current month.
  // Explicit-year detail records / documents must resolve them; otherwise leave as TBA.
  return "TBA";
}

export async function collectInvestorGainIpos(): Promise<LiveIpo[]> {
  const url = "https://www.investorgain.com/report/live-ipo-gmp/331/";
  logger.info({ url }, "investorgainCollector: fetching live IPO GMP report");

  try {
    const res = await retryFetch(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      logger.warn({ url, status: res.status }, "investorgainCollector: non-200");
      return [];
    }

    const html = await res.text();
    const $ = load(html);
    const table = $("table").first();
    if (!table.length) {
      logger.warn("investorgainCollector: no table found");
      return [];
    }

    // Dynamic header-based column mapping
    const colMap: Record<string, number> = {};
    const headerRow = table.find("thead tr").first().length ? table.find("thead tr").first() : table.find("tr").first();
    headerRow.find("th, td").each((idx, el) => {
      const text = $(el).text().toLowerCase().trim();
      if (text.includes("name")) colMap.name = idx;
      else if (text.includes("gmp")) colMap.gmp = idx;
      else if (text.includes("rating")) colMap.rating = idx;
      else if (text.includes("sub")) colMap.sub = idx;
      else if (text.includes("price")) colMap.price = idx;
      else if (text.includes("size")) colMap.size = idx;
      else if (text.includes("lot")) colMap.lot = idx;
      else if (text.includes("open")) colMap.open = idx;
      else if (text.includes("close")) colMap.close = idx;
      else if (text.includes("boa") || text.includes("allot")) colMap.allotment = idx;
      else if (text.includes("listing")) colMap.listing = idx;
    });

    // Fallbacks if headers were not explicitly matched
    const cName = colMap.name ?? 0;
    const cGmp = colMap.gmp ?? 1;
    const cRating = colMap.rating ?? 2;
    const cSub = colMap.sub ?? 3;
    const cPrice = colMap.price ?? 4;
    const cSize = colMap.size ?? 5;
    const cLot = colMap.lot ?? 6;
    const cOpen = colMap.open ?? 7;
    const cClose = colMap.close ?? 8;
    const cAllotment = colMap.allotment ?? 9;
    const cListing = colMap.listing ?? 10;

    const results: LiveIpo[] = [];

    const rows = table.find("tbody tr").length ? table.find("tbody tr") : table.find("tr").slice(1);

    rows.each((_i, tr) => {
      const tds = $(tr).find("td");
      if (tds.length < 8) return;

      const nameCell = tds.eq(cName);
      // Clean company name: prioritize <a> tag title or text
      const link = nameCell.find("a[href*='/ipo/'], a[href*='/gmp/']").first();
      let rawName = link.attr("title") || link.text().trim();
      if (!rawName) {
        // Fallback: clone cell, remove badges and email-protection tags
        const cellClone = nameCell.clone();
        cellClone.find("span, small, a.__cf_email__").remove();
        rawName = cellClone.text().trim();
      }
      if (!rawName || rawName.length < 2) return;

      const cellText = nameCell.text().toUpperCase();
      const isSme = cellText.includes("SME") || rawName.toUpperCase().includes("SME");
      const exchange: "NSE" | "BSE" = cellText.includes("BSE") ? "BSE" : "NSE";

      const cleanName = rawName
        .replace(/(BSE|NSE)\s*SME[A-Za-z0-9\s]*/gi, "")
        .replace(/\[email\s*protected\]/gi, "")
        .replace(/\([0-9.]+%\)/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!cleanName || cleanName.length < 2) return;

      // GMP & GMP %
      const gmpText = tds.eq(cGmp).text().trim();
      const gmpMatch = gmpText.match(/₹\s*([0-9.]+)/);
      const gmpPctMatch = gmpText.match(/\(([0-9.]+)%\)/);
      const gmp = gmpMatch ? parseFloat(gmpMatch[1]) : (gmpText.includes("--") ? 0 : null);
      const gmpPercent = gmpPctMatch ? parseFloat(gmpPctMatch[1]) : (gmpText.includes("--") ? 0 : null);

      // Rating (count flames or default to 3)
      const ratingText = tds.eq(cRating).text().trim();
      const fireCount = (ratingText.match(/🔥/g) || []).length;
      const rating = fireCount > 0 ? Math.min(5, Math.max(1, fireCount)) : 3;

      // Subscription
      const subText = tds.eq(cSub).text().replace("x", "").trim();
      const totalSub = parseFloat(subText) || null;

      // Price
      const rawPrice = tds.eq(cPrice).text().trim();
      const priceBand = rawPrice && rawPrice !== "-" ? (rawPrice.startsWith("₹") ? rawPrice : `₹${rawPrice}`) : "TBA";

      // Issue Size
      const rawSize = tds.eq(cSize).text().trim();
      const issueSize = rawSize && rawSize !== "-" ? (rawSize.startsWith("₹") ? rawSize : `₹${rawSize}`) : "TBA";

      // Lot Size
      const lotText = tds.eq(cLot).text().replace(/,/g, "").trim();
      const lotSize = parseInt(lotText, 10) || null;

      // Clean Dates (strip child tags like <small>GMP: xx</small>)
      const extractDateCellText = (colIndex: number): string => {
        const td = tds.eq(colIndex);
        if (!td.length) return "TBA";
        const clone = td.clone();
        clone.find("small, br, .text-muted, span").remove();
        return clone.text().trim();
      };

      const openDate = parseShortDateWithYear(extractDateCellText(cOpen));
      const closeDate = parseShortDateWithYear(extractDateCellText(cClose));
      const allotmentDate = parseShortDateWithYear(extractDateCellText(cAllotment));
      const listingDate = parseShortDateWithYear(extractDateCellText(cListing));

      const rawStatus = computeLiveStatus(openDate, closeDate, listingDate);
      const status: LiveIpo["status"] = (rawStatus === "withdrawn" || rawStatus === "cancelled") ? "closed" : rawStatus;
      const id = makeId(cleanName, isSme ? "sme" : undefined);
      const logoColor = logoColorFor(cleanName);
      const logoInitial = cleanName.charAt(0).toUpperCase();

      results.push({
        id,
        name: cleanName,
        symbol: cleanName.split(" ")[0].toUpperCase().slice(0, 8),
        type: isSme ? "SME" : "Mainboard",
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
        industry: "—",
        rating,
        retail: null,
        qib: null,
        nii: null,
        total: totalSub,
        gmp,
        gmpPercent,
        sourceUrl: url,
        sourceObservationTime: new Date(),
      });
    });

    logger.info({ count: results.length }, "investorgainCollector: successfully parsed live IPOs");
    return results;
  } catch (err: any) {
    logger.warn({ err: err.message }, "investorgainCollector: fetch failed");
    return [];
  }
}

export const collectChittorgarhIpos = collectInvestorGainIpos;
export type ChittorgarhIpo = LiveIpo;
