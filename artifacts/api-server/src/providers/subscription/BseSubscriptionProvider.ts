import { normalizeSubscriptionValue } from "../../collectors/subscriptionCollector";
import { SubscriptionResult } from "./NseSubscriptionProvider";

export class BseSubscriptionProvider {
  static readonly sourceName = "BSE Official Exchange Feed";

  static async fetchSubscription(scripCodeOrSymbol: string): Promise<SubscriptionResult | null> {
    if (!scripCodeOrSymbol) return null;

    try {
      const url = `https://api.bseindia.com/BseIndiaAPI/api/IpoSub/w?scripcode=${encodeURIComponent(scripCodeOrSymbol)}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json",
          "Referer": "https://www.bseindia.com/",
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

        if (total == null && (retail != null || qib != null || nii != null)) {
          total = Math.max(retail ?? 0, qib ?? 0, nii ?? 0);
        }

        return {
          source: this.sourceName,
          sourceCompanyName: scripCodeOrSymbol,
          retail,
          qib,
          nii,
          employee,
          total,
          capturedAt: new Date(),
          confidence: 95,
        };
      }
    } catch {
      // Non-fatal provider error
    }

    return null;
  }
}
