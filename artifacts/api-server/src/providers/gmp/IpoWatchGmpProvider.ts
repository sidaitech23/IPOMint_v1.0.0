import * as cheerio from "cheerio";
import { normalizeCompanyName } from "../../services/ipoIdentityResolver";
import { normalizeGmpValue } from "../../collectors/gmpCollector";
import { GmpResult } from "./InvestorGainGmpProvider";

export class IpoWatchGmpProvider {
  static readonly sourceName = "IPOWatch Indicator Feed";

  static async fetchGmpForCompany(companyName: string, priceBandHigh?: number | null): Promise<GmpResult | null> {
    const targetClean = normalizeCompanyName(companyName);
    if (!targetClean) return null;

    let match: { name: string; gmp: number } | null = null;

    // Strategy 1: Master Live GMP Table
    try {
      const res = await fetch("https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const html = await res.text();
        const $ = cheerio.load(html);

        $("table tr").each((_, row) => {
          const cells = $(row).find("td");
          if (cells.length >= 2) {
            const compName = $(cells[0]).text().trim();
            const rawGmpStr = $(cells[1]).text().trim() || $(cells[2]).text().trim();
            const norm = normalizeGmpValue(rawGmpStr);

            if (norm != null && compName) {
              const rowClean = normalizeCompanyName(compName);
              if (rowClean && (rowClean.includes(targetClean) || targetClean.includes(rowClean) || rowClean.slice(0, 5) === targetClean.slice(0, 5))) {
                match = { name: compName, gmp: norm };
                return false;
              }
            }
          }
        });
      }
    } catch {
      // Non-fatal, proceed to Strategy 2
    }

    // Strategy 2: IPOWatch Homepage Live Cards / Anchor Elements
    if (!match) {
      try {
        const res = await fetch("https://ipowatch.in/", {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
          },
          signal: AbortSignal.timeout(8000),
        });

        if (res.ok) {
          const html = await res.text();
          const $ = cheerio.load(html);

          $("a").each((_, el) => {
            const title = $(el).text().trim().replace(/\s+/g, " ");
            const gmpMatch = title.match(/([A-Z0-9\s.&'-]+?)\s*[▲▼●]?\s*\+?(-?\d+)/i);
            if (gmpMatch) {
              const compName = gmpMatch[1].trim();
              const normGmp = normalizeGmpValue(gmpMatch[2]);
              if (normGmp != null && compName) {
                const rowClean = normalizeCompanyName(compName);
                if (rowClean && (rowClean.includes(targetClean) || targetClean.includes(rowClean) || rowClean.slice(0, 5) === targetClean.slice(0, 5))) {
                  match = { name: compName, gmp: normGmp };
                  return false;
                }
              }
            }
          });
        }
      } catch {
        // Non-fatal
      }
    }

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

    return null;
  }
}
