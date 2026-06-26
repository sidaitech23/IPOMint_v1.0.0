import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { newsTable } from "@workspace/db";
import { logger } from "../lib/logger";

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  category: string;
  imageUrl: string;
  publishedAt: Date;
}

export const SOURCE_COLORS: Record<string, { color: string; initial: string }> = {
  "NSE India":              { color: "#003087", initial: "N" },
  "BSE India":              { color: "#DC2626", initial: "B" },
  "Economic Times":         { color: "#FF6900", initial: "E" },
  "The Economic Times":     { color: "#FF6900", initial: "E" },
  "Moneycontrol":           { color: "#3B4CF8", initial: "M" },
  "Mint":                   { color: "#1E3A8A", initial: "M" },
  "LiveMint":               { color: "#1E3A8A", initial: "L" },
  "Reuters":                { color: "#FF8000", initial: "R" },
  "Business Standard":      { color: "#1E3A8A", initial: "B" },
  "NDTV Profit":            { color: "#E63946", initial: "N" },
  "NDTV":                   { color: "#E63946", initial: "N" },
  "Financial Express":      { color: "#1E40AF", initial: "F" },
  "Hindustan Times":        { color: "#B91C1C", initial: "H" },
  "India Today":            { color: "#0EA5E9", initial: "I" },
  "Bloomberg":              { color: "#000000", initial: "B" },
};

// ─── Keywords ─────────────────────────────────────────────────────────────────

const IPO_KEYWORDS = [
  "ipo", "drhp", "allotment", "allot", "subscription", "subscri",
  "gmp", "grey market", "buyback", "mainboard", "sebi approval",
  "sebi filing", "listing gain", "ipo price", "issue price",
  "sme ipo", "nse ipo", "bse ipo", "initial public",
];

const EXCLUDE_KEYWORDS = [
  "nvidia", "amd", "openai", "tesla", "microsoft", "apple inc",
  "alphabet", "amazon", "meta platforms", "bitcoin", "ethereum",
  "cryptocurrency", "crypto", "us stock", "wall street",
  "dow jones", "nasdaq", "s&p 500", "federal reserve",
];

function isIpoRelated(title: string): boolean {
  const t = title.toLowerCase();
  return IPO_KEYWORDS.some((kw) => t.includes(kw));
}

function isExcluded(title: string): boolean {
  const t = title.toLowerCase();
  return EXCLUDE_KEYWORDS.some((kw) => t.includes(kw));
}

function isRelevant(title: string): boolean {
  return isIpoRelated(title) && !isExcluded(title);
}

// ─── Categorization ───────────────────────────────────────────────────────────

export function categorizeNews(title: string): { category: string; isAlert: boolean } {
  const t = title.toLowerCase();
  if (t.includes("gmp") || t.includes("grey market"))                              return { category: "GMP Alert",    isAlert: true  };
  if (t.includes("allot"))                                                          return { category: "Allotment",    isAlert: true  };
  if (t.includes("drhp") || t.includes("sebi approval") || t.includes("sebi filing")) return { category: "DRHP / SEBI",  isAlert: false };
  if (t.includes("subscri"))                                                        return { category: "Subscription", isAlert: false };
  if (t.includes("listing") || t.includes("listing gain") || t.includes("listed")) return { category: "Listing",      isAlert: false };
  if (t.includes("buyback"))                                                        return { category: "Buyback",      isAlert: false };
  if (t.includes("analyst") || t.includes("review") || t.includes("rating"))       return { category: "Analysis",     isAlert: false };
  if (t.includes("ipo") || t.includes("issue") || t.includes("sme") || t.includes("mainboard")) return { category: "IPO Update", isAlert: false };
  return { category: "IPO Update", isAlert: false };
}

// ─── Queries ──────────────────────────────────────────────────────────────────

// All queries are India-IPO specific. Broad "stock market" queries removed.
const QUERIES = [
  "India IPO 2026 NSE BSE",
  "Mainboard IPO India subscription allotment",
  "SME IPO India listing 2026",
  "DRHP India SEBI filing 2026",
  "IPO allotment status India",
  "IPO GMP grey market premium India",
  "NSE BSE IPO listing gain India",
  "buyback India offer 2026",
  "SEBI IPO approval India",
  "IPO subscription data India NSE",
];

// ─── Collector ────────────────────────────────────────────────────────────────

export async function collectNews(): Promise<NewsArticle[]> {
  logger.info({ queries: QUERIES.length }, "newsCollector: fetch started");
  const start = Date.now();
  const raw: NewsArticle[] = [];

  for (const q of QUERIES) {
    try {
      const res = await fetch(
        `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=8&enableNavLinks=false`,
        {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept": "application/json",
          },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!res.ok) {
        logger.warn({ q, status: res.status }, "newsCollector: query returned non-OK");
        continue;
      }
      const json = await res.json() as {
        news?: Array<{
          uuid?: string;
          title?: string;
          publisher?: string;
          link?: string;
          providerPublishTime?: number;
          thumbnail?: { resolutions?: Array<{ url?: string; width?: number }> };
        }>;
      };
      let queryHits = 0;
      for (const n of json.news ?? []) {
        const title = String(n.title ?? "").trim();
        if (!title) continue;

        // Hard filter: only keep articles that are clearly IPO-related
        if (!isRelevant(title)) {
          logger.info({ title: title.slice(0, 60) }, "newsCollector: excluded (not IPO-related)");
          continue;
        }

        const { category } = categorizeNews(title);
        const pub = n.providerPublishTime ? new Date(n.providerPublishTime * 1000) : new Date();
        const publisher = String(n.publisher ?? "Reuters");

        // Pick highest-resolution thumbnail
        const resolutions = n.thumbnail?.resolutions ?? [];
        const bestImage = resolutions.sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
        const imageUrl = bestImage?.url ?? "";

        raw.push({
          id: `yf-${n.uuid ?? Math.random().toString(36).slice(2)}`,
          title,
          summary: title,
          source: publisher,
          url: String(n.link ?? ""),
          category,
          imageUrl,
          publishedAt: pub,
        });
        queryHits++;
      }
      logger.info({ q, hits: queryHits }, "newsCollector: query complete");
    } catch (err) {
      logger.warn({ q, err }, "newsCollector: query failed");
    }
  }

  logger.info({ fetched: raw.length }, "newsCollector: raw IPO articles collected");

  // Deduplicate by normalised title prefix (first 50 chars, alphanumeric only)
  const seen = new Set<string>();
  const deduped: NewsArticle[] = [];
  for (const a of raw) {
    const key = a.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 50);
    if (!seen.has(key)) { seen.add(key); deduped.push(a); }
  }
  logger.info({ removed: raw.length - deduped.length }, "newsCollector: duplicates removed");

  // Sort newest first
  deduped.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
  const articles = deduped.slice(0, 40);

  if (articles.length > 0) {
    try {
      await db
        .insert(newsTable)
        .values(
          articles.map((a) => ({
            id: a.id,
            title: a.title,
            summary: a.summary,
            source: a.source,
            url: a.url,
            category: a.category,
            imageUrl: a.imageUrl,
            publishedAt: a.publishedAt,
          }))
        )
        .onConflictDoUpdate({
          target: newsTable.id,
          set: {
            title:       sql`excluded.title`,
            summary:     sql`excluded.summary`,
            source:      sql`excluded.source`,
            url:         sql`excluded.url`,
            category:    sql`excluded.category`,
            imageUrl:    sql`excluded.image_url`,
            publishedAt: sql`excluded.published_at`,
          },
        });
      logger.info({ count: articles.length }, "newsCollector: database updated");
    } catch (err) {
      logger.error({ err }, "newsCollector: failed to save articles to DB");
    }
  }

  logger.info({ durationMs: Date.now() - start, articles: articles.length }, "newsCollector: complete");
  return articles;
}
