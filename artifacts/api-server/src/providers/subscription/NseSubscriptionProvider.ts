import { normalizeSubscriptionValue } from "../../collectors/subscriptionCollector";

export interface SubscriptionResult {
  source: string;
  sourceCompanyName: string;
  retail: number | null;
  qib: number | null;
  nii: number | null;
  bNii?: number | null;
  sNii?: number | null;
  employee?: number | null;
  total: number | null;
  capturedAt: Date;
  confidence: number;
}

export class NseSubscriptionProvider {
  static readonly sourceName = "NSE Official Exchange Feed";

  static async fetchSubscription(symbol: string): Promise<SubscriptionResult | null> {
    if (!symbol) return null;

    try {
      // Step 1: Session Cookie Acquisition
      const sessionRes = await fetch("https://www.nseindia.com", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(5000),
      });

      const cookies = sessionRes.headers.getSetCookie ? sessionRes.headers.getSetCookie().join("; ") : (sessionRes.headers.get("set-cookie") || "");

      const url = `https://www.nseindia.com/api/ipo-detail?symbol=${encodeURIComponent(symbol)}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*",
          "Referer": "https://www.nseindia.com/market-data/all-upcoming-issues-ipo",
          "Cookie": cookies,
        },
        signal: AbortSignal.timeout(5000),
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

        if (total == null && (retail != null || qib != null || nii != null)) {
          total = Math.max(retail ?? 0, qib ?? 0, nii ?? 0);
        }

        return {
          source: this.sourceName,
          sourceCompanyName: json.companyName || symbol,
          retail,
          qib,
          nii,
          employee,
          total,
          capturedAt: new Date(),
          confidence: 100,
        };
      }
    } catch {
      // Non-fatal provider error
    }

    return null;
  }
}
