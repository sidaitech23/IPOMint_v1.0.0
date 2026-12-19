import { db } from "@workspace/db";
import { subscriptionsTable, ipoSubscriptionHistoryTable, iposTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { logger } from "../lib/logger";
import { computeLiveStatus, isWithinSubscriptionWindow } from "../lib/ipoDateUtils";
import * as cheerio from "cheerio";

export interface SubscriptionResult {
  ipoId: string;
  retail: number | null;
  qib: number | null;
  nii: number | null;
  employee: number | null;
  total: number | null;
  source: string;
}

/**
 * Safely parses string subscription values (e.g. "2.70x", "2.70", "2.7 Times", "-", "N/A")
 * into clean numeric floats. Preserves 0 as a valid numeric value. Returns null for non-numeric/NA values.
 */
export function normalizeSubscriptionValue(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") {
    return isNaN(raw) ? null : raw;
  }

  const str = String(raw).trim();
  if (!str || str === "-" || str === "—" || str.toUpperCase() === "N/A" || str.toUpperCase() === "NA" || str.toUpperCase() === "NOT AVAILABLE" || str.toUpperCase() === "TBA") {
    return null;
  }

  // Extract number pattern (support decimal multiples like 2.70x, 0.45x, 0x)
  const match = str.match(/([+-]?\d+(?:\.\d+)?)/);
  if (match) {
    const val = parseFloat(match[1]);
    return isNaN(val) ? null : val;
  }

  return null;
}

let cachedNseCookies: string | null = null;
let lastNseCookieTime = 0;

async function getNseSessionCookies(): Promise<string> {
  const now = Date.now();
  if (cachedNseCookies && now - lastNseCookieTime < 10 * 60 * 1000) {
    return cachedNseCookies;
  }
  try {
    const res = await fetch("https://www.nseindia.com", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(6000),
    });
    const rawCookies = res.headers.get("set-cookie") ?? "";
    cachedNseCookies = rawCookies.split(",").map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");
    lastNseCookieTime = now;
    return cachedNseCookies;
  } catch (e) {
    return "";
  }
}

/**
 * Fetches subscription figures from NSE Official API
 */
export async function fetchNseSubscription(symbol: string): Promise<Omit<SubscriptionResult, "ipoId"> | null> {
  try {
    const cookies = await getNseSessionCookies();
    const url = `https://www.nseindia.com/api/ipo-detail?symbol=${encodeURIComponent(symbol)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        Referer: "https://www.nseindia.com/",
        Cookie: cookies,
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return null;
    const json = (await res.json()) as any;

    if (json && Array.isArray(json.bidDetails) && json.bidDetails.length > 0) {
      let retail: number | null = null;
      let qib: number | null = null;
      let nii: number | null = null;
      let employee: number | null = null;
      let total: number | null = null;

      for (const cat of json.bidDetails) {
        const catName = String(cat.category || cat.categoryName || "").toLowerCase();
        const val = normalizeSubscriptionValue(cat.noOfTime || cat.subTimes || cat.subscription);

        if (catName.includes("retail") || catName.includes("rii")) retail = val;
        else if (catName.includes("qib")) qib = val;
        else if (catName.includes("nii") || catName.includes("non-institutional")) nii = val;
        else if (catName.includes("employee")) employee = val;
        else if (catName.includes("total") || catName.includes("overall")) total = val;
      }

      if (total === null && json.demandGraphALL?.noOfTimesIssueSubscribed) {
        total = normalizeSubscriptionValue(json.demandGraphALL.noOfTimesIssueSubscribed);
      }

      if (total === null) {
        const validCategories = [retail, qib, nii].filter((x): x is number => x != null);
        if (validCategories.length > 0) {
          total = Math.max(...validCategories);
        }
      }

      return {
        retail,
        qib,
        nii,
        employee,
        total,
        source: "NSE Official Exchange Feed",
      };
    } else if (json && json.subscriptionData) {
      const qib = normalizeSubscriptionValue(json.subscriptionData.qib);
      const nii = normalizeSubscriptionValue(json.subscriptionData.nii);
      const retail = normalizeSubscriptionValue(json.subscriptionData.retail);
      const employee = normalizeSubscriptionValue(json.subscriptionData.employee);
      let total = normalizeSubscriptionValue(json.subscriptionData.total);

      if (total === null && json.demandGraphALL?.noOfTimesIssueSubscribed) {
        total = normalizeSubscriptionValue(json.demandGraphALL.noOfTimesIssueSubscribed);
      }

      if (total === null) {
        const validCategories = [retail, qib, nii].filter((x): x is number => x != null);
        if (validCategories.length > 0) {
          total = Math.max(...validCategories);
        }
      }

      return {
        retail,
        qib,
        nii,
        employee,
        total,
        source: "NSE Official Exchange Feed",
      };
    }
  } catch (err: any) {
    logger.debug({ symbol, err: err.message }, "[SubscriptionCollector] NSE API fetch failed");
  }
  return null;
}

/**
 * Fetches subscription figures from BSE Official API
 */
export async function fetchBseSubscription(symbolOrCode: string): Promise<Omit<SubscriptionResult, "ipoId"> | null> {
  try {
    const url = `https://api.bseindia.com/BseIndiaAPI/api/IpoSub/w?scripcode=${encodeURIComponent(symbolOrCode)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "application/json",
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return null;
    const json = (await res.json()) as any;

    if (Array.isArray(json) && json.length > 0) {
      let retail: number | null = null;
      let qib: number | null = null;
      let nii: number | null = null;
      let employee: number | null = null;
      let total: number | null = null;

      for (const cat of json) {
        const catName = String(cat.Category || cat.categoryName || "").toLowerCase();
        const val = normalizeSubscriptionValue(cat.Times || cat.subTimes || cat.subscription);

        if (catName.includes("retail")) retail = val;
        else if (catName.includes("qib")) qib = val;
        else if (catName.includes("nii") || catName.includes("non-institutional")) nii = val;
        else if (catName.includes("employee")) employee = val;
        else if (catName.includes("total") || catName.includes("overall")) total = val;
      }

      if (total === null) {
        const validCategories = [retail, qib, nii].filter((x): x is number => x != null);
        if (validCategories.length > 0) {
          total = Math.max(...validCategories);
        }
      }

      return {
        retail,
        qib,
        nii,
        employee,
        total,
        source: "BSE Official Exchange Feed",
      };
    }
  } catch (err: any) {
    logger.debug({ symbolOrCode, err: err.message }, "[SubscriptionCollector] BSE API fetch failed");
  }
  return null;
}

/**
 * Fallback parser for web aggregator data
 */
export async function fetchAggregatorSubscription(companyName: string): Promise<Omit<SubscriptionResult, "ipoId"> | null> {
  const cleanComp = companyName
    .toLowerCase()
    .replace(/\b(limited|ltd|private|pvt|ipo|public issue)\b/gi, "")
    .replace(/[^a-z0-9]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  try {
    const res = await fetch("https://www.investorgain.com/report/ipo-subscription-live/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      let found: Omit<SubscriptionResult, "ipoId"> | null = null;

      const firstToken = cleanComp.split(" ")[0];

      $("table tr").each((_, row) => {
        const text = $(row).text().toLowerCase();
        if (firstToken && firstToken.length >= 4 && text.includes(firstToken)) {
          const cells = $(row).find("td");
          if (cells.length >= 5) {
            const qib = normalizeSubscriptionValue($(cells[1]).text());
            const nii = normalizeSubscriptionValue($(cells[2]).text());
            const retail = normalizeSubscriptionValue($(cells[3]).text());
            let total = normalizeSubscriptionValue($(cells[4]).text());

            if (total === null) {
              const validCategories = [retail, qib, nii].filter((x): x is number => x != null);
              if (validCategories.length > 0) {
                total = Math.max(...validCategories);
              }
            }

            found = {
              retail,
              qib,
              nii,
              employee: null,
              total,
              source: "InvestorGain (Web Aggregator)",
            };
            return false;
          }
        }
      });

      return found;
    }
  } catch (err: any) {
    logger.debug({ companyName, err: err.message }, "[SubscriptionCollector] Aggregator subscription fetch failed");
  }
  return null;
}

/**
 * Collects subscription for a single IPO following official exchange priority:
 * 1. NSE Official Exchange API
 * 2. BSE Official Exchange API
 * 3. Market Aggregator Feed
 */
export async function collectSubscriptionForIpo(ipo: {
  id: string;
  name: string;
  symbol?: string | null;
  exchange?: string | null;
  status: string;
  openDate?: string | null;
  closeDate?: string | null;
}): Promise<SubscriptionResult | null> {
  // Only fetch for live or active bidding window IPOs
  const isRelevant = ipo.status === "live" || isWithinSubscriptionWindow(ipo.openDate ?? null, ipo.closeDate ?? null);

  if (!isRelevant) {
    // For closed/listed IPOs, preserve existing DB subscription values without clearing!
    return null;
  }

  const symbol = ipo.symbol || ipo.id;
  const isBseOnly = ipo.exchange?.toUpperCase() === "BSE";
  let data: Omit<SubscriptionResult, "ipoId"> | null = null;

  if (isBseOnly) {
    // STRICT SOURCE ATTRIBUTION: BSE-only offering. Query BSE official collector only.
    // Do NOT query NSE and do NOT identify BSE data as NSE!
    data = await fetchBseSubscription(symbol);
    if (!data) {
      logger.info(
        { ipoId: ipo.id, exchange: "BSE" },
        "[SubscriptionCollector] Official BSE collector unavailable/blocked by WAF. Preserving source attribution without fabricating NSE data."
      );
    }
  } else {
    // Tier 1: NSE official API
    data = await fetchNseSubscription(symbol);

    // Tier 2: BSE official API if NSE is unavailable and issue is dual-listed
    if (!data && (!ipo.exchange || ipo.exchange.toUpperCase().includes("BSE"))) {
      data = await fetchBseSubscription(symbol);
    }
  }

  // Tier 3: Aggregator (Only if exchange data is unavailable)
  if (!data) {
    data = await fetchAggregatorSubscription(ipo.name);
  }

  if (!data) {
    logger.info({ ipoId: ipo.id, name: ipo.name }, "[SubscriptionCollector] No new subscription data found. Preserving existing DB values.");
    return null;
  }

  return {
    ipoId: ipo.id,
    ...data,
  };
}

/**
 * Refreshes subscription for all live/active IPOs and upserts into subscriptions table.
 */
export async function refreshAllSubscriptions(): Promise<number> {
  logger.info("[SubscriptionCollector] Starting active subscription refresh cycle...");

  const allIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      symbol: iposTable.symbol,
      exchange: iposTable.exchange,
      status: iposTable.status,
      openDate: iposTable.openDate,
      closeDate: iposTable.closeDate,
    })
    .from(iposTable);

  const eligible = allIpos.filter((i) => {
    const calcStatus = computeLiveStatus(i.openDate, i.closeDate, null);
    return i.status === "live" || calcStatus === "live";
  });
  let upsertedCount = 0;

  for (const ipo of eligible) {
    try {
      const subResult = await collectSubscriptionForIpo(ipo);
      if (!subResult) continue;

      // UPSERT subscriptions table with source attribution and lastSuccessfulAt
      await db
        .insert(subscriptionsTable)
        .values({
          ipoId: ipo.id,
          retail: subResult.retail,
          qib: subResult.qib,
          nii: subResult.nii,
          employee: subResult.employee,
          total: subResult.total,
          source: subResult.source,
          lastSuccessfulAt: new Date(),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: subscriptionsTable.ipoId,
          set: {
            retail: subResult.retail,
            qib: subResult.qib,
            nii: subResult.nii,
            employee: subResult.employee,
            total: subResult.total,
            source: subResult.source,
            lastSuccessfulAt: new Date(),
            updatedAt: new Date(),
          },
        });

      // Insert snapshot into ipoSubscriptionHistoryTable ONLY if values have changed
      const [lastHistory] = await db
        .select()
        .from(ipoSubscriptionHistoryTable)
        .where(eq(ipoSubscriptionHistoryTable.ipoId, ipo.id))
        .orderBy(desc(ipoSubscriptionHistoryTable.capturedAt))
        .limit(1);

      const hasChanged = !lastHistory ||
        lastHistory.total !== subResult.total ||
        lastHistory.retail !== subResult.retail ||
        lastHistory.qib !== subResult.qib ||
        lastHistory.nii !== subResult.nii ||
        lastHistory.employee !== subResult.employee ||
        lastHistory.source !== subResult.source;

      if (hasChanged) {
        const historyRows = await db
          .select({ id: ipoSubscriptionHistoryTable.id })
          .from(ipoSubscriptionHistoryTable)
          .where(eq(ipoSubscriptionHistoryTable.ipoId, ipo.id));
        const dayNumber = historyRows.length + 1;

        await db.insert(ipoSubscriptionHistoryTable).values({
          id: `${ipo.id}-sub-${Date.now()}`,
          ipoId: ipo.id,
          retail: subResult.retail,
          qib: subResult.qib,
          nii: subResult.nii,
          employee: subResult.employee,
          total: subResult.total,
          dayNumber,
          source: subResult.source,
          capturedAt: new Date(),
        });
      }

      upsertedCount++;
      logger.info(
        { ipo: ipo.name, total: subResult.total, retail: subResult.retail, qib: subResult.qib, source: subResult.source },
        "[SubscriptionCollector] Successfully updated subscription"
      );
    } catch (err: any) {
      logger.warn({ ipoId: ipo.id, err: err.message }, "[SubscriptionCollector] Upsert failed for IPO");
    }

    await new Promise((r) => setTimeout(r, 200));
  }

  logger.info({ totalEligible: eligible.length, upsertedCount }, "[SubscriptionCollector] Refresh cycle completed.");
  return upsertedCount;
}

// Backwards compatibility export
export async function collectSubscriptions(ipoIds?: string[]): Promise<SubscriptionResult[]> {
  const results: SubscriptionResult[] = [];
  let targetIds = ipoIds;
  if (!targetIds || targetIds.length === 0) {
    const liveRows = await db.select({ id: iposTable.id }).from(iposTable).where(eq(iposTable.status, "live"));
    targetIds = liveRows.map((r) => r.id);
  }
  for (const id of targetIds) {
    const [row] = await db.select().from(iposTable).where(eq(iposTable.id, id)).limit(1);
    if (row) {
      const res = await collectSubscriptionForIpo(row);
      if (res) results.push(res);
    }
  }
  return results;
}
