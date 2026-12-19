import * as cheerio from "cheerio";
import { normalizeCompanyName } from "../../services/ipoIdentityResolver";
import { normalizeSubscriptionValue } from "../../collectors/subscriptionCollector";
import { SubscriptionResult } from "./NseSubscriptionProvider";

export class IpoWatchSubscriptionProvider {
  static readonly sourceName = "IPOWatch Market Feed";

  static async fetchSubscription(companyName: string): Promise<SubscriptionResult | null> {
    const targetClean = normalizeCompanyName(companyName);
    if (!targetClean) return null;

    try {
      const res = await fetch("https://www.ipowatch.in/ipo-subscription-numbers-status/", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) return null;
      const html = await res.text();
      const $ = cheerio.load(html);
      let match: SubscriptionResult | null = null;

      $("table tr").each((_, row) => {
        const compCell = $(row).find("td").first().text().trim();
        const rowClean = normalizeCompanyName(compCell);

        if (rowClean && (rowClean.includes(targetClean) || targetClean.includes(rowClean) || rowClean.slice(0, 5) === targetClean.slice(0, 5))) {
          const cells = $(row).find("td");
          if (cells.length >= 4) {
            const qib = normalizeSubscriptionValue($(cells[1]).text());
            const nii = normalizeSubscriptionValue($(cells[2]).text());
            const retail = normalizeSubscriptionValue($(cells[3]).text());
            const total = normalizeSubscriptionValue($(cells[4]).text()) ?? Math.max(retail ?? 0, qib ?? 0, nii ?? 0);

            match = {
              source: this.sourceName,
              sourceCompanyName: compCell,
              retail,
              qib,
              nii,
              employee: null,
              total,
              capturedAt: new Date(),
              confidence: 85,
            };
            return false;
          }
        }
      });

      if (match) return match;
    } catch {
      // Non-fatal provider error
    }

    return null;
  }
}
