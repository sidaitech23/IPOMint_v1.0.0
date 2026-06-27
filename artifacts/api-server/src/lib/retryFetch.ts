import { logger } from "./logger";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetch with automatic retry on network errors or non-2xx responses.
 *
 * - On 403 / 429 (bot-blocked): returns immediately without retrying.
 * - On network error or other non-200: waits baseDelayMs * attempt, then retries.
 * - maxRetries = 2 means 3 total attempts (attempt 0, 1, 2).
 */
export async function retryFetch(
  url: string,
  options: RequestInit,
  maxRetries = 2,
  baseDelayMs = 1500,
): Promise<Response> {
  let lastErr: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, options);

      // Bot-blocked — do not retry, caller will mark the provider accordingly
      if (res.status === 403 || res.status === 429) {
        if (attempt > 0) {
          logger.warn({ url, status: res.status, attempt }, "retryFetch: bot-blocked — aborting retries");
        }
        return res;
      }

      // Success or a non-retryable status (e.g. 404 "not found") — return as-is
      if (res.ok || res.status === 404) return res;

      // Non-200 and retryable
      if (attempt < maxRetries) {
        const delay = baseDelayMs * (attempt + 1);
        logger.warn({ url, status: res.status, attempt, delayMs: delay }, "retryFetch: non-200, retrying");
        await sleep(delay);
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        const delay = baseDelayMs * (attempt + 1);
        logger.warn({ url, err, attempt, delayMs: delay }, "retryFetch: network error, retrying");
        await sleep(delay);
        continue;
      }
    }
  }

  throw lastErr ?? new Error(`retryFetch: all ${maxRetries + 1} attempts failed for ${url}`);
}
