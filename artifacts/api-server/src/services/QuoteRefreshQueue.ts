import { logger } from "../lib/logger";

export interface QuoteData {
  price: number;
  change: number | null;
  changePercent: number | null;
  asOf: string | null;
  isStale: boolean;
  previousClose?: number | null;
}

export interface QuoteCacheEntry {
  data: QuoteData;
  fetchedAt: number;
  symbol: string;
}

interface SymbolBackoffState {
  consecutiveFailures: number;
  nextAttemptAt: number;
}

/**
 * Known Indian national/exchange trading holidays (YYYY-MM-DD in IST).
 * Note: Exchange special sessions (such as evening Muhurat trading on Diwali)
 * and unscheduled clearing halts require real-time market status feeds.
 */
const INDIAN_MARKET_HOLIDAYS = new Set<string>([
  // 2025 official holidays
  "2025-01-26", "2025-02-26", "2025-03-14", "2025-03-31", "2025-04-10",
  "2025-04-14", "2025-04-18", "2025-05-01", "2025-06-07", "2025-08-15",
  "2025-08-27", "2025-10-02", "2025-10-21", "2025-10-22", "2025-11-05", "2025-12-25",
  // 2026 official holidays
  "2026-01-26", "2026-02-17", "2026-03-03", "2026-03-20", "2026-03-27",
  "2026-04-03", "2026-04-14", "2026-05-01", "2026-05-27", "2026-08-15",
  "2026-10-02", "2026-10-20", "2026-11-08", "2026-11-24", "2026-12-25",
]);

/**
 * Normal trading hours approximation for Indian equity markets (NSE & BSE).
 * Standard continuous trading hours: Monday through Friday, 09:15 to 15:30 IST.
 * Excludes weekends and official Indian exchange trading holidays.
 *
 * NOTE: This is a normal-hours calendar approximation. Live exchange-driven
 * states (special sessions such as evening Muhurat trading, circuit breaker halts,
 * or exchange clearing delays) must be verified via real-time market observation flags.
 */
export function isNormalMarketHoursApproximation(now = new Date()): boolean {
  // IST is UTC + 5h 30m = 330 minutes = 19,800,000 milliseconds
  const istMs = now.getTime() + 19800000;
  const istDate = new Date(istMs);
  const day = istDate.getUTCDay(); // 0 is Sun, 6 is Sat
  if (day === 0 || day === 6) return false;

  const yyyy = istDate.getUTCFullYear();
  const mm = String(istDate.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(istDate.getUTCDate()).padStart(2, "0");
  const dateStr = `${yyyy}-${mm}-${dd}`;
  if (INDIAN_MARKET_HOLIDAYS.has(dateStr)) return false;

  const currentMinuteOfDay = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
  // 09:15 IST = 555 min, 15:30 IST = 930 min
  return currentMinuteOfDay >= 555 && currentMinuteOfDay <= 930;
}

// Backward-compatible alias
export const isIndianMarketOpen = isNormalMarketHoursApproximation;

/**
 * Determines staleness based on true provider market observation timestamp and market hours.
 * If market is open: stale if observation is older than 20 minutes.
 * If market is closed: stale (represents closing or previous-session quote).
 */
export function computeQuoteStaleness(regularMarketTimeSeconds?: number | null, now = Date.now()): { asOf: string | null; isStale: boolean } {
  if (!regularMarketTimeSeconds || regularMarketTimeSeconds <= 0) {
    return { asOf: null, isStale: true };
  }

  const observationMs = regularMarketTimeSeconds * 1000;
  const asOf = new Date(observationMs).toISOString();
  const marketOpen = isNormalMarketHoursApproximation(new Date(now));

  if (!marketOpen) {
    return { asOf, isStale: true };
  }

  const ageMs = now - observationMs;
  const isStale = ageMs > 20 * 60 * 1000;
  return { asOf, isStale };
}

export class QuoteRefreshQueue {
  private cache = new Map<string, QuoteCacheEntry>();
  private backoffMap = new Map<string, SymbolBackoffState>();
  private inFlight = new Set<string>();
  private pendingQueue: string[] = [];
  private queuedSet = new Set<string>();
  private drainListeners: Array<() => void> = [];

  private readonly FRESH_TTL = 5 * 60 * 1000;       // 5 minutes
  private readonly MAX_STALE_TTL = 24 * 60 * 60 * 1000; // 24 hours
  private readonly MAX_CONCURRENCY = 4;
  private readonly BASE_RETRY_DELAY = 30 * 1000;    // 30 seconds
  private readonly MAX_RETRY_DELAY = 15 * 60 * 1000; // 15 minutes

  /**
   * Returns a cached quote synchronously if available and within retention limits.
   * Dynamically evaluates freshness against the market observation time.
   */
  public getCachedQuote(symbol: string): QuoteData | null {
    const entry = this.cache.get(symbol);
    if (!entry) return null;

    const now = Date.now();
    if (now - entry.fetchedAt > this.MAX_STALE_TTL) {
      return null;
    }

    const { isStale } = computeQuoteStaleness(
      entry.data.asOf ? Math.floor(new Date(entry.data.asOf).getTime() / 1000) : null,
      now
    );

    return {
      ...entry.data,
      isStale,
    };
  }

  /**
   * Fetches quote for a single symbol from Yahoo Finance.
   */
  public async fetchQuote(symbol: string): Promise<QuoteData | null> {
    const cached = this.cache.get(symbol);
    const now = Date.now();

    // If cache is fresh, return cached quote
    if (cached && now - cached.fetchedAt < this.FRESH_TTL) {
      return this.getCachedQuote(symbol);
    }

    try {
      const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1m&range=1d`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        this.recordFailure(symbol);
        return null;
      }

      const json = await res.json() as {
        chart: {
          result: Array<{
            meta: {
              regularMarketPrice: number;
              chartPreviousClose?: number | null;
              regularMarketTime?: number;
            };
          }> | null;
        };
      };

      const meta = json.chart?.result?.[0]?.meta;
      if (!meta || meta.regularMarketPrice == null) {
        this.recordFailure(symbol);
        return null;
      }

      const price = meta.regularMarketPrice;
      const rawPreviousClose = meta.chartPreviousClose;
      const previousClose = typeof rawPreviousClose === "number" && rawPreviousClose > 0
        ? rawPreviousClose
        : null;

      let change: number | null = null;
      let changePercent: number | null = null;

      if (previousClose != null && previousClose > 0) {
        change = Math.round((price - previousClose) * 100) / 100;
        changePercent = Math.round(((price - previousClose) / previousClose) * 10000) / 100;
      }

      const { asOf, isStale } = computeQuoteStaleness(meta.regularMarketTime, now);

      const quote: QuoteData = {
        price: Math.round(price * 100) / 100,
        change,
        changePercent,
        asOf,
        isStale,
        previousClose: previousClose != null ? Math.round(previousClose * 100) / 100 : null,
      };

      this.cache.set(symbol, {
        data: quote,
        fetchedAt: now,
        symbol,
      });

      // Clear any backoff on success
      this.backoffMap.delete(symbol);
      return quote;
    } catch (err: any) {
      this.recordFailure(symbol);
      return null;
    }
  }

  /**
   * Records failure and schedules exponential backoff.
   */
  private recordFailure(symbol: string): void {
    const now = Date.now();
    const state = this.backoffMap.get(symbol) || { consecutiveFailures: 0, nextAttemptAt: 0 };
    const failures = state.consecutiveFailures + 1;
    const delay = Math.min(this.MAX_RETRY_DELAY, this.BASE_RETRY_DELAY * Math.pow(2, failures - 1));
    this.backoffMap.set(symbol, {
      consecutiveFailures: failures,
      nextAttemptAt: now + delay,
    });
    logger.debug({ symbol, failures, delayMs: delay }, "[QuoteRefreshQueue] Quote fetch failed; backoff applied");
  }

  /**
   * Enqueues symbols for background refresh into a single shared pending queue.
   * Deduplicates symbols against both currently in-flight requests and already-queued symbols.
   * Respects concurrency limits, TTLs, and exponential backoff retry windows.
   */
  public enqueueRefresh(symbols: string[]): void {
    const now = Date.now();

    for (const sym of symbols) {
      if (!sym) continue;

      // Deduplicate: already running or already in the pending queue
      if (this.inFlight.has(sym) || this.queuedSet.has(sym)) {
        continue;
      }

      // Check backoff cooldown
      const backoff = this.backoffMap.get(sym);
      if (backoff && now < backoff.nextAttemptAt) {
        continue;
      }

      // Check cache freshness
      const cached = this.cache.get(sym);
      if (cached && now - cached.fetchedAt < this.FRESH_TTL) {
        continue;
      }

      this.pendingQueue.push(sym);
      this.queuedSet.add(sym);
    }

    this.pumpQueue();
  }

  /**
   * Worker pump: drains the shared pending queue up to MAX_CONCURRENCY concurrent workers.
   * When an in-flight worker completes, it immediately triggers pumpQueue() so waiting items
   * are never starved or dropped.
   */
  private pumpQueue(): void {
    while (this.inFlight.size < this.MAX_CONCURRENCY && this.pendingQueue.length > 0) {
      const sym = this.pendingQueue.shift()!;
      this.queuedSet.delete(sym);

      if (this.inFlight.has(sym)) continue;

      this.inFlight.add(sym);
      this.fetchQuote(sym)
        .catch((err) => {
          logger.debug({ symbol: sym, err: err?.message }, "[QuoteRefreshQueue] Worker fetch error");
        })
        .finally(() => {
          this.inFlight.delete(sym);
          this.pumpQueue();
          this.notifyIfDrained();
        });
    }

    this.notifyIfDrained();
  }

  private notifyIfDrained(): void {
    if (this.inFlight.size === 0 && this.pendingQueue.length === 0) {
      const listeners = this.drainListeners;
      this.drainListeners = [];
      for (const fn of listeners) {
        try {
          fn();
        } catch {}
      }
    }
  }

  /**
   * For tests and graceful shutdowns: waits until all in-flight and pending queue work completes.
   */
  public async waitForDrain(): Promise<void> {
    if (this.inFlight.size === 0 && this.pendingQueue.length === 0) {
      return;
    }
    return new Promise((resolve) => {
      this.drainListeners.push(resolve);
    });
  }

  public getQueueStats(): { inFlight: number; pending: number; cached: number } {
    return {
      inFlight: this.inFlight.size,
      pending: this.pendingQueue.length,
      cached: this.cache.size,
    };
  }

  public clear(): void {
    this.cache.clear();
    this.backoffMap.clear();
    this.inFlight.clear();
    this.pendingQueue = [];
    this.queuedSet.clear();
    this.drainListeners = [];
  }
}

export const quoteRefreshQueue = new QuoteRefreshQueue();

