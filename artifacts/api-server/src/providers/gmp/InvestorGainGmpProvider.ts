import * as cheerio from "cheerio";
import { normalizeCompanyName } from "../../services/ipoIdentityResolver";
import { normalizeGmpValue } from "../../collectors/gmpCollector";

export interface GmpResult {
  ipoId?: string;
  source: string;
  sourceCompanyName: string;
  gmp: number | null;
  gmpPercent?: number | null;
  estimatedListingPrice?: number | null;
  capturedAt: Date;
  confidence: number;
}

export class InvestorGainGmpProvider {
  static readonly sourceName = "InvestorGain Indicator Feed";

  static async fetchGmpForCompany(companyName: string, priceBandHigh?: number | null): Promise<GmpResult | null> {
    const targetClean = normalizeCompanyName(companyName);
    if (!targetClean) return null;

    try {
      const res = await fetch("https://www.investorgain.com/report/live-ipo-gmp/331/", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) return null;

      const html = await res.text();
      const $ = cheerio.load(html);
      let match: { name: string; raw: string; gmp: number } | null = null;

      $("tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length >= 3) {
          const compName = $(cells[0]).text().trim();
          const rawGmpStr = $(cells[2]).text().trim();
          const norm = normalizeGmpValue(rawGmpStr);

          if (norm != null && compName) {
            const rowClean = normalizeCompanyName(compName);
            if (rowClean && (rowClean.includes(targetClean) || targetClean.includes(rowClean) || rowClean.slice(0, 5) === targetClean.slice(0, 5))) {
              match = { name: compName, raw: rawGmpStr, gmp: norm };
              return false; // Break loop
            }
          }
        }
      });

      if (match) {
        let gmpPercent: number | null = null;
        let estimatedListingPrice: number | null = null;

        if (priceBandHigh && priceBandHigh > 0) {
          gmpPercent = parseFloat(((match.gmp / priceBandHigh) * 100).toFixed(2));
          estimatedListingPrice = priceBandHigh + match.gmp;
        }

        return {
          source: this.sourceName,
          sourceCompanyName: match.name,
          gmp: match.gmp,
          gmpPercent,
          estimatedListingPrice,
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
