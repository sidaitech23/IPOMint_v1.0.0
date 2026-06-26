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
  "NSE India":         { color: "#003087", initial: "N" },
  "BSE India":         { color: "#DC2626", initial: "B" },
  "Economic Times":    { color: "#FF6900", initial: "E" },
  "Moneycontrol":      { color: "#3B4CF8", initial: "M" },
  "Mint":              { color: "#1E3A8A", initial: "M" },
  "Reuters":           { color: "#FF8000", initial: "R" },
  "Business Standard": { color: "#1E3A8A", initial: "B" },
  "NDTV":              { color: "#E63946", initial: "N" },
  "LiveMint":          { color: "#1E3A8A", initial: "L" },
  "Financial Express": { color: "#1E40AF", initial: "F" },
};

export function categorizeNews(title: string): { category: string; isAlert: boolean } {
  const t = title.toLowerCase();
  if (t.includes("gmp") || t.includes("grey market")) return { category: "GMP Alert",    isAlert: true  };
  if (t.includes("allot"))                             return { category: "Allotment",    isAlert: true  };
  if (t.includes("subscri"))                           return { category: "Subscription", isAlert: false };
  if (t.includes("list"))                              return { category: "Listing",      isAlert: false };
  if (t.includes("analyst") || t.includes("review") || t.includes("rating")) return { category: "Analysis", isAlert: false };
  if (t.includes("ipo") || t.includes("issue") || t.includes("sme") || t.includes("sebi")) return { category: "IPO Update", isAlert: false };
  return { category: "Market", isAlert: false };
}

const QUERIES = [
  "India IPO NSE BSE 2026",
  "SME IPO India 2026 listing",
  "Mainboard IPO India allotment",
  "NSE IPO subscription grey market premium",
  "BSE IPO listing GMP allotment",
  "SEBI IPO India stock market",
  "stock market IPO India upcoming open",
];

export async function collectNews(): Promise<NewsArticle[]> {
  logger.info({ queries: QUERIES.length }, "newsCollector: fetch started");
  const start = Date.now();
  const raw: NewsArticle[] = [];

  for (const q of QUERIES) {
    try {
      const res = await fetch(
        `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=6&enableNavLinks=false`,
        {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
          signal: AbortSignal.timeout(7000),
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
          thumbnail?: { resolutions?: Array<{ url?: string }> };
        }>;
      };
      for (const n of json.news ?? []) {
        const title = String(n.title ?? "").trim();
        if (!title) continue;
        const { category } = categorizeNews(title);
        const pub = n.providerPublishTime ? new Date(n.providerPublishTime * 1000) : new Date();
        const publisher = String(n.publisher ?? "Reuters");
        const imageUrl = n.thumbnail?.resolutions?.[0]?.url ?? "";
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
      }
    } catch (err) {
      logger.warn({ q, err }, "newsCollector: query failed");
    }
  }

  logger.info({ fetched: raw.length }, "newsCollector: raw articles collected");

  const seen = new Set<string>();
  const deduped: NewsArticle[] = [];
  for (const a of raw) {
    const key = a.title.toLowerCase().replace(/[^a-z0-9 ]/g, "").slice(0, 50);
    if (!seen.has(key)) { seen.add(key); deduped.push(a); }
  }
  logger.info({ removed: raw.length - deduped.length }, "newsCollector: duplicates removed");

  deduped.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
  const articles = deduped.slice(0, 30);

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
