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

      // Audit and log raw response details for debugging bot/CDN blocks
      if (!res.ok) {
        let bodySnippet = "";
        try {
          const clone = res.clone();
          bodySnippet = (await clone.text()).slice(0, 250);
        } catch {
          bodySnippet = "(Failed to read body)";
        }
        
        let errorType = "UNKNOWN_ERROR";
        if (res.status === 401 || res.status === 403) {
          errorType = "AUTHENTICATION_OR_BOT_BLOCKED";
        } else if (res.status === 429) {
          errorType = "RATE_LIMIT_ERROR";
        } else if (res.status >= 500) {
          errorType = "EXTERNAL_SERVER_ERROR";
        } else if (res.status === 404) {
          errorType = "NOT_FOUND";
        }

        logger.warn(
          {
            url,
            status: res.status,
            statusText: res.statusText,
            errorType,
            attempt,
            bodySnippet,
          },
          `retryFetch: raw response error [${errorType}]`
        );
      }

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
    } catch (err: any) {
      lastErr = err;
      const isDnsError = err?.code === "ENOTFOUND" || String(err?.message || "").includes("ENOTFOUND");
      if (isDnsError) {
        logger.warn({ url, err: err?.message, attempt }, "retryFetch: DNS unresolvable (ENOTFOUND) — aborting retries");
        throw err;
      }
      logger.warn({ url, err, attempt }, "retryFetch: network fetch execution failed");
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
