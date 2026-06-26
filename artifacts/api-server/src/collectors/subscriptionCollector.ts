import { logger } from "../lib/logger";

export interface SubscriptionResult {
  ipoId: string;
  retail: number;
  qib: number;
  nii: number;
  total: number;
}

/**
 * Map from our internal IPO IDs to Chittorgarh IPO page slugs.
 * Chittorgarh uses Next.js SSR, so __NEXT_DATA__ is embedded in plain HTML —
 * no JS execution required. InvestorGain is a secondary fallback.
 */
const CHITTORGARH_SLUGS: Record<string, string> = {
  "boat":            "boat-lifestyle-accessories-ipo",
  "zepto":           "zepto-kiranakart-technologies-ipo",
  "vedic-agro":      "vedic-agro-sciences-ipo",
  "orion-infra":     "orion-infra-projects-ipo",
  "rajsree-elec":    "rajsree-electricals-ipo",
  "ather-energy":    "ather-energy-ipo",
  "tata-capital":    "tata-capital-ipo",
  "navi-tech":       "navi-technologies-ipo",
  "oyo-hotels":      "oyo-oravel-stays-ipo",
  "physics-wallah":  "physicswallah-ipo",
  "bluestone-co":    "bluestone-company-ipo",
  "moksha8-pharma":  "moksha8-pharma-ipo",
  "pine-labs":       "pine-labs-ipo",
  "groww":           "groww-billionbrains-garage-ventures-ipo",
  "meesho":          "meesho-ipo",
};

const INVESTORGAIN_SLUGS: Record<string, string> = {
  "boat":           "boat",
  "zepto":          "zepto",
  "vedic-agro":     "vedic-agro-sciences",
  "ather-energy":   "ather-energy",
  "tata-capital":   "tata-capital",
  "pine-labs":      "pine-labs",
  "groww":          "groww",
  "meesho":         "meesho",
};

const TIMEOUT_MS = 8000;

function safeParseFloat(v: unknown): number {
  if (typeof v === "number") return isNaN(v) ? 0 : v;
  if (typeof v === "string") {
    const n = parseFloat(v.replace(/[^0-9.]/g, ""));
    return isNaN(n) ? 0 : n;
  }
  return 0;
}

/**
 * Extract subscription figures from Chittorgarh's __NEXT_DATA__ JSON blob.
 * Chittorgarh embeds full page props in a <script id="__NEXT_DATA__"> tag.
 */
function parseChittorgarhNextData(html: string, ipoId: string): Omit<SubscriptionResult, "ipoId"> | null {
  try {
    const match = html.match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
    if (!match) return null;

    const json = JSON.parse(match[1]) as Record<string, unknown>;

    // Walk the props tree looking for subscription data
    const props = (json as { props?: { pageProps?: Record<string, unknown> } }).props?.pageProps;
    if (!props) return null;

    // Chittorgarh exposes subscription figures in various shapes depending on page version.
    // Try common known keys.
    const sub =
      (props["subscriptionData"] as Record<string, unknown> | undefined) ??
      (props["ipoSubscription"] as Record<string, unknown> | undefined) ??
      (props["subscription"] as Record<string, unknown> | undefined) ??
      (props["ipoDetail"] as { subscription?: Record<string, unknown> } | undefined)?.subscription;

    if (!sub || typeof sub !== "object") {
      // Also try a flat structure where retail/qib/nii live directly in pageProps
      const retail = safeParseFloat(props["retailSubscription"] ?? props["retail"]);
      const qib    = safeParseFloat(props["qibSubscription"]    ?? props["qib"]);
      const nii    = safeParseFloat(props["niiSubscription"]    ?? props["nii"]);
      const total  = safeParseFloat(props["totalSubscription"]  ?? props["total"]);
      if (total > 0) {
        logger.info({ ipoId, retail, qib, nii, total }, "subscriptionCollector: parsed flat pageProps from Chittorgarh");
        return { retail, qib, nii, total };
      }
      return null;
    }

    const subObj = sub as Record<string, unknown>;
    const retail = safeParseFloat(
      subObj["retail"] ?? subObj["Retail"] ?? subObj["retailCategory"] ?? subObj["retailSubscription"] ?? 0
    );
    const qib = safeParseFloat(
      subObj["qib"] ?? subObj["QIB"] ?? subObj["qibCategory"] ?? subObj["qibSubscription"] ?? 0
    );
    const nii = safeParseFloat(
      subObj["nii"] ?? subObj["NII"] ?? subObj["hni"] ?? subObj["HNI"] ?? subObj["niiCategory"] ?? 0
    );
    const total = safeParseFloat(
      subObj["total"] ?? subObj["Total"] ?? subObj["totalSubscription"] ?? subObj["overallSubscription"] ?? 0
    );

    if (total > 0 || retail > 0) {
      logger.info({ ipoId, retail, qib, nii, total }, "subscriptionCollector: parsed subscription from Chittorgarh __NEXT_DATA__");
      return { retail, qib, nii, total };
    }
    return null;
  } catch (err) {
    logger.warn({ err, ipoId }, "subscriptionCollector: failed to parse Chittorgarh __NEXT_DATA__");
    return null;
  }
}

/**
 * Parse InvestorGain's subscription data from embedded page JSON or HTML tables.
 * InvestorGain uses a mixture of React and SSR data.
 */
function parseInvestorGainHtml(html: string, ipoId: string): Omit<SubscriptionResult, "ipoId"> | null {
  try {
    // Look for JSON data objects embedded in script tags
    const scriptMatches = html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi);
    for (const m of scriptMatches) {
      const content = m[1];
      if (!content.includes("subscription") && !content.includes("Subscription")) continue;
      // Try to find a JSON object containing subscription data
      const objMatch = content.match(/\{[\s\S]*?"retail"[\s\S]*?\}/);
      if (objMatch) {
        try {
          const obj = JSON.parse(objMatch[0]) as Record<string, unknown>;
          const retail = safeParseFloat(obj["retail"] ?? obj["Retail"] ?? 0);
          const qib    = safeParseFloat(obj["qib"]    ?? obj["QIB"]    ?? 0);
          const nii    = safeParseFloat(obj["nii"]    ?? obj["NII"]    ?? obj["hni"] ?? 0);
          const total  = safeParseFloat(obj["total"]  ?? obj["Total"]  ?? 0);
          if (total > 0) {
            logger.info({ ipoId, retail, qib, nii, total }, "subscriptionCollector: parsed subscription from InvestorGain script");
            return { retail, qib, nii, total };
          }
        } catch {
          // not valid JSON, continue
        }
      }
    }

    // Fallback: look for data-* attributes or window.__data patterns
    const windowDataMatch = html.match(/window\.__(?:data|state|props)\s*=\s*(\{[\s\S]*?\});/);
    if (windowDataMatch) {
      try {
        const obj = JSON.parse(windowDataMatch[1]) as Record<string, unknown>;
        const sub = (obj["subscription"] ?? obj["subscriptionData"]) as Record<string, unknown> | undefined;
        if (sub && typeof sub === "object") {
          const retail = safeParseFloat(sub["retail"] ?? 0);
          const qib    = safeParseFloat(sub["qib"]    ?? 0);
          const nii    = safeParseFloat(sub["nii"]    ?? sub["hni"] ?? 0);
          const total  = safeParseFloat(sub["total"]  ?? 0);
          if (total > 0) {
            logger.info({ ipoId, retail, qib, nii, total }, "subscriptionCollector: parsed subscription from InvestorGain window.__data");
            return { retail, qib, nii, total };
          }
        }
      } catch {
        // not valid JSON
      }
    }

    return null;
  } catch (err) {
    logger.warn({ err, ipoId }, "subscriptionCollector: failed to parse InvestorGain HTML");
    return null;
  }
}

async function tryChittorgarh(ipoId: string, slug: string): Promise<Omit<SubscriptionResult, "ipoId"> | null> {
  const url = `https://www.chittorgarh.com/ipo/${slug}/subscription/`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-IN,en;q=0.9",
        Referer: "https://www.chittorgarh.com/",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!res.ok) {
      logger.warn({ ipoId, slug, status: res.status }, "subscriptionCollector: Chittorgarh returned non-200");
      return null;
    }

    const html = await res.text();
    return parseChittorgarhNextData(html, ipoId);
  } catch (err) {
    logger.warn({ err, ipoId, slug }, "subscriptionCollector: Chittorgarh fetch failed (expected in server env)");
    return null;
  }
}

async function tryInvestorGain(ipoId: string, slug: string): Promise<Omit<SubscriptionResult, "ipoId"> | null> {
  const url = `https://www.investorgain.com/report/ipo-subscription/${slug}/`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-IN,en;q=0.9",
        Referer: "https://www.investorgain.com/",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!res.ok) {
      logger.warn({ ipoId, slug, status: res.status }, "subscriptionCollector: InvestorGain returned non-200");
      return null;
    }

    const html = await res.text();
    return parseInvestorGainHtml(html, ipoId);
  } catch (err) {
    logger.warn({ err, ipoId, slug }, "subscriptionCollector: InvestorGain fetch failed (expected in server env)");
    return null;
  }
}

/**
 * Attempt to fetch live subscription figures for a set of IPO IDs.
 * Tries Chittorgarh first (Next.js __NEXT_DATA__), then InvestorGain.
 * Returns only entries where at least one figure was successfully fetched.
 * Caller is responsible for deciding whether to overwrite existing non-zero DB values.
 */
export async function collectSubscriptions(
  ipoIds: string[],
): Promise<SubscriptionResult[]> {
  const results: SubscriptionResult[] = [];

  // Run requests with small concurrency limit to be respectful
  for (let i = 0; i < ipoIds.length; i += 3) {
    const batch = ipoIds.slice(i, i + 3);
    const settled = await Promise.allSettled(
      batch.map(async (ipoId) => {
        const cgSlug = CHITTORGARH_SLUGS[ipoId];
        const igSlug = INVESTORGAIN_SLUGS[ipoId];

        let data: Omit<SubscriptionResult, "ipoId"> | null = null;

        if (cgSlug) {
          data = await tryChittorgarh(ipoId, cgSlug);
        }

        if (!data && igSlug) {
          data = await tryInvestorGain(ipoId, igSlug);
        }

        if (!data) {
          logger.info({ ipoId }, "subscriptionCollector: no data from any source, keeping existing DB values");
          return null;
        }

        return { ipoId, ...data } as SubscriptionResult;
      }),
    );

    for (const s of settled) {
      if (s.status === "fulfilled" && s.value) {
        results.push(s.value);
      }
    }
  }

  logger.info(
    { attempted: ipoIds.length, fetched: results.length },
    "subscriptionCollector: collection complete",
  );
  return results;
}
