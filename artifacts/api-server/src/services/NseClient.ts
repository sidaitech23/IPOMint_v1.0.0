import { logger } from "../lib/logger";

export interface NseSubscriptionDetails {
  symbol: string;
  companyName?: string;
  retail: number | null;
  qib: number | null;
  nii: number | null;
  bNii?: number | null;
  sNii?: number | null;
  employee?: number | null;
  total: number | null;
  categories: {
    category: string;
    offeredShares?: number | null;
    appliedShares?: number | null;
    subscriptionMultiple?: number | null;
  }[];
  httpStatus: number;
  responseBytes: number;
  capturedAt: Date;
}

export class NseClient {
  private static cookies: string = "";
  private static sessionExpiry: number = 0;

  private static async getSessionCookies(): Promise<string> {
    const now = Date.now();
    if (this.cookies && now < this.sessionExpiry) {
      return this.cookies;
    }

    try {
      logger.info("NseClient: Initiating landing page session cookie handshake...");
      const res = await fetch("https://www.nseindia.com", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(3000),
      });

      if (res.ok) {
        const rawCookies = res.headers.getSetCookie ? res.headers.getSetCookie().join("; ") : (res.headers.get("set-cookie") || "");
        this.cookies = rawCookies;
        this.sessionExpiry = Date.now() + 5 * 60 * 1000; // 5-minute session reuse
        logger.info({ cookieLength: this.cookies.length }, "NseClient: Session cookie acquired successfully");
        return this.cookies;
      }
    } catch (err: any) {
      logger.warn({ err: err.message }, "NseClient: Failed landing page session handshake");
    }

    return "";
  }

  static async fetchIpoSubscription(symbol: string): Promise<NseSubscriptionDetails | null> {
    if (!symbol) return null;

    const cookie = await this.getSessionCookies();
    if (!cookie) return null;
    const url = `https://www.nseindia.com/api/ipo-detail?symbol=${encodeURIComponent(symbol)}`;

    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*",
          "Referer": "https://www.nseindia.com/market-data/all-upcoming-issues-ipo",
          "Cookie": cookie,
        },
        signal: AbortSignal.timeout(3000),
      });

      const httpStatus = res.status;
      if (!res.ok) {
        logger.warn({ symbol, httpStatus, url }, "NseClient: Non-200 HTTP response");
        return null;
      }

      const text = await res.text();
      const responseBytes = text.length;

      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {
        logger.warn({ symbol, responseBytes }, "NseClient: Response payload is not valid JSON (HTML/Cloudflare)");
        return null;
      }

      const categories: { category: string; offeredShares?: number | null; appliedShares?: number | null; subscriptionMultiple?: number | null }[] = [];
      let retail: number | null = null;
      let qib: number | null = null;
      let nii: number | null = null;
      let bNii: number | null = null;
      let sNii: number | null = null;
      let employee: number | null = null;
      let total: number | null = null;

      if (json && Array.isArray(json.bidDetails)) {
        for (const item of json.bidDetails) {
          const catName = String(item.category || item.categoryName || "").toLowerCase();
          const offered = parseFloat(item.noOfSharesOffered || item.offered) || null;
          const applied = parseFloat(item.noOfSharesBid || item.bidded) || null;
          let multiple = parseFloat(item.noOfTime || item.subTimes || item.subscription) || null;

          if (multiple == null && offered && applied && offered > 0) {
            multiple = parseFloat((applied / offered).toFixed(2));
          }

          categories.push({ category: catName, offeredShares: offered, appliedShares: applied, subscriptionMultiple: multiple });

          if (catName.includes("retail") || catName.includes("rii")) retail = multiple;
          else if (catName.includes("qib")) qib = multiple;
          else if (catName.includes("bnii") || catName.includes("b-nii") || catName.includes("big nii")) bNii = multiple;
          else if (catName.includes("snii") || catName.includes("s-nii") || catName.includes("small nii")) sNii = multiple;
          else if (catName.includes("nii") || catName.includes("non-institutional")) nii = multiple;
          else if (catName.includes("emp") || catName.includes("employee")) employee = multiple;
          else if (catName.includes("total")) total = multiple;
        }
      }

      return {
        symbol,
        companyName: json?.companyName || symbol,
        retail,
        qib,
        nii,
        bNii,
        sNii,
        employee,
        total: total ?? (retail != null ? retail : null),
        categories,
        httpStatus,
        responseBytes,
        capturedAt: new Date(),
      };
    } catch (err: any) {
      logger.error({ symbol, err: err.message }, "NseClient: Network or execution exception");
      return null;
    }
  }
}
