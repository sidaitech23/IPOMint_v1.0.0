import { desc } from "drizzle-orm";
import { db } from "@workspace/db";
import { newsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { collectNews, SOURCE_COLORS, categorizeNews, type NewsArticle } from "../collectors/newsCollector";

export interface ApiNewsItem {
  id: string;
  title: string;
  source: string;
  time: string;
  publishedAt: string;
  category: string;
  isAlert: boolean;
  logoColor: string;
  logoInitial: string;
  summary: string;
  link: string;
  imageUrl: string;
}

const NEWS_CACHE_TTL = 5 * 60 * 1000;
let newsCache: { data: ApiNewsItem[]; fetchedAt: number } | null = null;

function timeAgo(d: Date): string {
  const secs = Math.floor((Date.now() - d.getTime()) / 1000);
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  if (secs < 604800) return `${Math.floor(secs / 86400)}d ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function articleToApiItem(a: NewsArticle): ApiNewsItem {
  const logo = SOURCE_COLORS[a.source] ?? { color: "#6B7280", initial: a.source.charAt(0).toUpperCase() };
  const { isAlert } = categorizeNews(a.title);
  return {
    id: a.id,
    title: a.title,
    source: a.source,
    time: timeAgo(a.publishedAt),
    publishedAt: a.publishedAt.toISOString(),
    category: a.category,
    isAlert,
    logoColor: logo.color,
    logoInitial: logo.initial,
    summary: a.summary,
    link: a.url,
    imageUrl: a.imageUrl,
  };
}

async function loadFromDb(): Promise<ApiNewsItem[]> {
  const rows = await db
    .select()
    .from(newsTable)
    .orderBy(desc(newsTable.publishedAt))
    .limit(30);

  return rows.map((r) => {
    const logo = SOURCE_COLORS[r.source] ?? { color: "#6B7280", initial: r.source.charAt(0).toUpperCase() };
    const { isAlert } = categorizeNews(r.title);
    const pub = r.publishedAt ?? new Date();
    return {
      id: r.id,
      title: r.title,
      source: r.source,
      time: timeAgo(pub),
      publishedAt: pub.toISOString(),
      category: r.category ?? "IPO Update",
      isAlert,
      logoColor: logo.color,
      logoInitial: logo.initial,
      summary: r.summary ?? r.title,
      link: r.url ?? "",
      imageUrl: r.imageUrl ?? "",
    };
  });
}

export async function getNews(forceRefresh = false): Promise<ApiNewsItem[]> {
  const start = Date.now();

  if (!forceRefresh && newsCache && Date.now() - newsCache.fetchedAt < NEWS_CACHE_TTL) {
    logger.info({ cachedCount: newsCache.data.length, durationMs: Date.now() - start }, "newsService: served from cache");
    return newsCache.data;
  }

  try {
    const articles = await collectNews();
    if (articles.length > 0) {
      const data = articles.map(articleToApiItem);
      newsCache = { data, fetchedAt: Date.now() };
      logger.info({ count: data.length, forced: forceRefresh, durationMs: Date.now() - start }, "newsService: cache refreshed from live source");
      return data;
    }
    logger.warn("newsService: live fetch returned 0 articles — falling back to DB");
  } catch (err) {
    logger.warn({ err }, "newsService: live fetch failed — falling back to DB");
  }

  try {
    const dbData = await loadFromDb();
    if (dbData.length > 0) {
      newsCache = { data: dbData, fetchedAt: Date.now() };
      logger.info({ count: dbData.length, durationMs: Date.now() - start }, "newsService: served from DB fallback");
      return dbData;
    }
  } catch (err) {
    logger.error({ err }, "newsService: DB fallback also failed");
  }

  logger.warn({ durationMs: Date.now() - start }, "newsService: no articles available from live or DB");
  return [];
}

export function clearNewsCache(): void {
  newsCache = null;
  logger.info("newsService: cache cleared");
}

export function startNewsScheduler(): void {
  logger.info("newsService: scheduler starting — interval 5 min");
  getNews(true).catch((e) => logger.warn({ err: e }, "newsService: initial warm-up failed"));
  setInterval(() => {
    getNews(true).catch((e) => logger.warn({ err: e }, "newsService: scheduled refresh failed"));
  }, 5 * 60 * 1000);
}
