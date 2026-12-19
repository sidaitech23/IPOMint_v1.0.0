import { db } from "@workspace/db";
import { iposTable, ipoGmpHistoryTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { logger } from "../lib/logger";
import { computeLiveStatus } from "../lib/ipoDateUtils";
import * as cheerio from "cheerio";

export interface GmpFetchResult {
  ipoId: string;
  companyName: string;
  gmp: number | null;
  gmpPercent: number | null;
  estimatedListingPrice: number | null;
  source: string;
  sourcePublicationTime: Date | null;
  issuerObservationTime: string | null;
  fetchedAt: Date;
  recordedAt: Date;
}

export function parsePriceBandHigh(priceBand: string | null | undefined): number | null {
  if (!priceBand) return null;
  const matches = priceBand.match(/(\d+(?:\.\d+)?)/g);
  if (matches && matches.length > 0) {
    const nums = matches.map(Number).filter((n) => !isNaN(n));
    if (nums.length > 0) return Math.max(...nums);
  }
  return null;
}

/**
 * Normalizes raw string or numeric GMP inputs down to clean numeric values.
 * Handles formats like: "₹52", "52", "+52", "₹52 (+12.3%)", "₹0", "-", "N/A"
 * Real 0 is preserved as a valid numeric 0.
 */
export function normalizeGmpValue(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") {
    return isNaN(raw) ? null : raw;
  }
  const str = String(raw).trim();
  if (!str || str === "-" || str === "—" || str.toUpperCase() === "N/A" || str.toUpperCase() === "NA" || str.toUpperCase() === "TBA") {
    return null;
  }
  // Extract signed integer or float (supports 0, +225, -15, ₹516)
  const match = str.match(/([+-]?\d+(?:\.\d+)?)/);
  if (match) {
    const val = parseFloat(match[1]);
    return isNaN(val) ? null : val;
  }
  return null;
}

const LIVE_IPOWATCH_GMP_URL = "https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/";
const INVESTORGAIN_GMP_URL = "https://www.investorgain.com/report/live-ipo-gmp/331/";

/**
 * Normalizes issuer name for strict matching.
 * Retains significant name tokens while stripping corporate legal suffixes and status labels.
 */
export function cleanCompanyNameForMatching(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(limited|ltd|private|pvt|ipo|public issue|upcoming|open|closed|\(c\)|allotted)\b/gi, "")
    .replace(/[^a-z0-9\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts distinct meaningful words from a company name (tokens >= 2 chars).
 */
export function extractTokens(name: string): string[] {
  return cleanCompanyNameForMatching(name)
    .split(" ")
    .filter((t) => t.length >= 2);
}

export interface LiveGmpEntry {
  rawName: string;
  cleanName: string;
  tokens: string[];
  category: "Mainboard" | "SME";
  dates?: string;
  gmp: number;
  source: string;
  sourcePublicationTime: Date | null;
  issuerObservationTime: string | null;
  fetchedAt: Date;
}

/**
 * Matches an IPO candidate against feed entries using strict prioritization:
 * 1. Market Category match (Mainboard to Mainboard, SME to SME)
 * 2. Exact normalized name match
 * 3. Complete token set subset match (all tokens of candidate present in entry, or vice versa)
 * 4. Strictly REJECTS ambiguous partial prefixes (e.g. "fusion klassroom" vs "fusion cx")
 */
export function matchGmpEntry(
  candidate: { id: string; name: string; type: string; openDate?: string | null; closeDate?: string | null },
  feed: LiveGmpEntry[]
): LiveGmpEntry | null {
  const isCandidateSme = candidate.type?.toLowerCase() === "sme" || candidate.id.startsWith("sme-");
  const candTokens = extractTokens(candidate.name);
  const candClean = cleanCompanyNameForMatching(candidate.name);

  if (!candClean || candTokens.length === 0) return null;

  // Filter entries matching the same market tier (Mainboard vs SME)
  const tierEntries = feed.filter((e) => {
    return isCandidateSme ? e.category === "SME" : e.category === "Mainboard";
  });

  // Priority 1: Exact normalized string match
  const exact = tierEntries.find((e) => e.cleanName === candClean);
  if (exact) return exact;

  // Priority 2: Full token overlap match with collision prevention
  const tokenMatches = tierEntries.filter((e) => {
    if (e.tokens.length === 0) return false;
    // Check if every candidate token is in entry tokens
    const candInEntry = candTokens.every((t) => e.tokens.includes(t));
    // Check if every entry token is in candidate tokens
    const entryInCand = e.tokens.every((t) => candTokens.includes(t));

    if (candInEntry || entryInCand) {
      // Disambiguation: ensure there are no contradicting distinctive tokens
      const differingCand = candTokens.filter((t) => !e.tokens.includes(t));
      const differingEntry = e.tokens.filter((t) => !candTokens.includes(t));

      // If either has an extra distinct token of >= 3 chars, reject to avoid cross-matching entities
      if (differingCand.some((t) => t.length >= 3) && differingEntry.some((t) => t.length >= 3)) {
        return false;
      }
      return true;
    }
    return false;
  });

  if (tokenMatches.length === 1) {
    return tokenMatches[0];
  }

  return null;
}

/**
 * Fetches all current live GMP entries from IPOWatch in a single batch with category & timestamp detection.
 */
export async function fetchLiveGmpFeed(): Promise<LiveGmpEntry[]> {
  const entries: LiveGmpEntry[] = [];
  try {
    const res = await fetch(LIVE_IPOWATCH_GMP_URL, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      const fetchedAt = new Date();

      // Extract page-level source publication timestamp (WordPress post modified time)
      let sourcePublicationTime: Date | null = null;
      const timeElem = $("time[datetime]").first();
      if (timeElem.length > 0) {
        const dtStr = timeElem.attr("datetime");
        if (dtStr) {
          const d = new Date(dtStr);
          if (!isNaN(d.getTime())) sourcePublicationTime = d;
        }
      }

      $("table").each((tableIdx, table) => {
        // Table 0 is Mainboard, Table 1 is SME on IPOWatch
        const category: "Mainboard" | "SME" = tableIdx === 1 ? "SME" : "Mainboard";

        $(table).find("tr").each((_, row) => {
          const cells = $(row).find("td");
          if (cells.length >= 2) {
            const rawName = $(cells[0]).text().trim().replace(/\s+/g, " ");
            const rawGmp = $(cells[1]).text().trim();
            const dateText = cells.length >= 6 ? $(cells[5]).text().trim() : undefined;
            const parsed = normalizeGmpValue(rawGmp);

            if (parsed !== null && rawName.length > 2 && !rawName.toLowerCase().includes("company")) {
              const clean = cleanCompanyNameForMatching(rawName);
              if (clean) {
                // Per-issuer observation time if explicitly present in row cells, otherwise null
                // Do NOT use whole-page WordPress timestamps as individual IPO market observation timestamps!
                let issuerObservationTime: string | null = null;
                if (cells.length >= 7) {
                  const extra = $(cells[6]).text().trim();
                  if (extra && (extra.includes(":") || extra.includes("AM") || extra.includes("PM"))) {
                    issuerObservationTime = extra;
                  }
                }

                entries.push({
                  rawName,
                  cleanName: clean,
                  tokens: extractTokens(rawName),
                  category,
                  dates: dateText,
                  gmp: parsed,
                  source: "IPO Watch (Unofficial Market Indicator)",
                  sourcePublicationTime,
                  issuerObservationTime,
                  fetchedAt,
                });
              }
            }
          }
        });
      });
    }
  } catch (err: any) {
    logger.warn({ err: err.message }, "[GMPCollector] Live IPOWatch feed fetch failed");
  }

  // Tier 2 fallback: if IPOWatch returned no entries, try InvestorGain
  if (entries.length === 0) {
    try {
      const res = await fetch(INVESTORGAIN_GMP_URL, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const html = await res.text();
        const $ = cheerio.load(html);
        const fetchedAt = new Date();

        $("tr").each((_, row) => {
          const cells = $(row).find("td");
          if (cells.length >= 3) {
            const rawName = $(cells[0]).text().trim().replace(/\s+/g, " ");
            const rawGmp = $(cells[2]).text().trim();
            const parsed = normalizeGmpValue(rawGmp);
            const isSme = rawName.toLowerCase().includes("sme");

            if (parsed !== null && rawName.length > 2) {
              const clean = cleanCompanyNameForMatching(rawName);
              if (clean) {
                entries.push({
                  rawName,
                  cleanName: clean,
                  tokens: extractTokens(rawName),
                  category: isSme ? "SME" : "Mainboard",
                  gmp: parsed,
                  source: "InvestorGain (Unofficial Market Indicator)",
                  sourcePublicationTime: null,
                  issuerObservationTime: null,
                  fetchedAt,
                });
              }
            }
          }
        });
      }
    } catch (err: any) {
      logger.warn({ err: err.message }, "[GMPCollector] Live InvestorGain feed fetch failed");
    }
  }

  return entries;
}

/**
 * Fetches GMP data for a single IPO using the live feed.
 * ALWAYS labeled: "Unofficial Market Indicator"
 */
export async function collectGmpForIpo(
  ipoId: string,
  companyName: string,
  priceBandHigh?: number | null,
  ipoType = "Mainboard"
): Promise<GmpFetchResult | null> {
  const feed = await fetchLiveGmpFeed();
  const match = matchGmpEntry({ id: ipoId, name: companyName, type: ipoType }, feed);

  if (!match) {
    logger.info({ ipoId, companyName }, "[GMPCollector] No corroborated GMP found for company. Preserving existing.");
    return null;
  }

  let gmpPercent: number | null = null;
  let estimatedListingPrice: number | null = null;

  if (priceBandHigh && priceBandHigh > 0) {
    gmpPercent = parseFloat(((match.gmp / priceBandHigh) * 100).toFixed(2));
    estimatedListingPrice = priceBandHigh + match.gmp;
  }

  return {
    ipoId,
    companyName,
    gmp: match.gmp,
    gmpPercent,
    estimatedListingPrice,
    source: match.source,
    sourcePublicationTime: match.sourcePublicationTime,
    issuerObservationTime: match.issuerObservationTime,
    fetchedAt: match.fetchedAt,
    recordedAt: new Date(),
  };
}

/**
 * Persists current summary GMP on iposTable and logs history snapshot on ipoGmpHistoryTable.
 * Highly optimized: single network request to fetch active feed, followed by strict category & token matching.
 * Deduplicates strictly on value change: zero artificial periodic snapshots.
 */
export async function updateGmpForActiveIpos(): Promise<number> {
  logger.info("[GMPCollector] Starting active IPO GMP collection cycle...");

  const liveFeed = await fetchLiveGmpFeed();
  logger.info({ feedCount: liveFeed.length }, "[GMPCollector] Live GMP entries retrieved");

  if (liveFeed.length === 0) {
    logger.warn("[GMPCollector] No live GMP entries returned from sources — skipping cycle to preserve existing data");
    return 0;
  }

  const activeIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      type: iposTable.type,
      status: iposTable.status,
      priceBand: iposTable.priceBand,
      openDate: iposTable.openDate,
      closeDate: iposTable.closeDate,
      listingDate: iposTable.listingDate,
    })
    .from(iposTable);

  const eligible = activeIpos.filter((i) => {
    const calcStatus = computeLiveStatus(i.openDate, i.closeDate, i.listingDate);
    return i.status === "upcoming" || i.status === "live" || calcStatus === "upcoming" || calcStatus === "live";
  });
  let updatedCount = 0;
  let changedSnapshots = 0;
  let unchangedSnapshots = 0;

  for (const ipo of eligible) {
    try {
      const match = matchGmpEntry(ipo, liveFeed);
      if (!match) continue;

      const priceBandHigh = parsePriceBandHigh(ipo.priceBand);
      let gmpPercent: number | null = null;
      let estimatedListingPrice: number | null = null;

      if (priceBandHigh && priceBandHigh > 0) {
        gmpPercent = parseFloat(((match.gmp / priceBandHigh) * 100).toFixed(2));
        estimatedListingPrice = priceBandHigh + match.gmp;
      }

      // Update current summary on iposTable
      await db
        .update(iposTable)
        .set({
          gmp: match.gmp,
          gmpPercent: gmpPercent,
          updatedAt: new Date(),
        })
        .where(eq(iposTable.id, ipo.id));

      // Strict history deduplication: ONLY insert snapshot if value has changed
      const [lastHistory] = await db
        .select()
        .from(ipoGmpHistoryTable)
        .where(eq(ipoGmpHistoryTable.ipoId, ipo.id))
        .orderBy(desc(ipoGmpHistoryTable.recordedAt))
        .limit(1);

      const hasChanged = !lastHistory || lastHistory.gmp !== match.gmp;

      if (hasChanged) {
        await db.insert(ipoGmpHistoryTable).values({
          id: `${ipo.id}-gmp-${Date.now()}`,
          ipoId: ipo.id,
          gmp: match.gmp,
          gmpPercent: gmpPercent,
          estimatedListingPrice: estimatedListingPrice,
          source: match.source,
          sourcePublicationTime: match.sourcePublicationTime,
          issuerObservationTime: match.issuerObservationTime,
          fetchedAt: match.fetchedAt,
          recordedAt: new Date(),
        });
        changedSnapshots++;
      } else {
        unchangedSnapshots++;
      }

      updatedCount++;
      logger.info(
        {
          ipo: ipo.name,
          gmp: match.gmp,
          gmpPercent,
          source: match.source,
          hasChanged,
        },
        "[GMPCollector] Successfully updated GMP"
      );
    } catch (err: any) {
      logger.warn({ ipoId: ipo.id, err: err.message }, "[GMPCollector] Update failed for IPO");
    }
  }

  logger.info(
    { totalEligible: eligible.length, updatedCount, changedSnapshots, unchangedSnapshots },
    "[GMPCollector] Cycle completed."
  );
  return updatedCount;
}
