import * as cheerio from "cheerio";
import { normalizeDomain, validateDomain } from "./domainUtils";
import { ILogoProvider, LogoResult } from "./LogoProvider";
import { LogoValidator, validateUrlForSsrf } from "./LogoValidator";
import { logger } from "../../lib/logger";

interface Candidate {
  url: string;
  score: number;
}

export class OfficialWebsiteLogoProvider implements ILogoProvider {
  getLogoUrl(domain: string): string | null {
    const norm = normalizeDomain(domain);
    if (!validateDomain(norm)) return null;
    return `https://${norm}/favicon.ico`;
  }

  async getLogo(domain: string, companyName?: string): Promise<LogoResult | null> {
    const norm = normalizeDomain(domain);
    if (!validateDomain(norm)) return null;

    try {
      const siteUrl = `https://${norm}`;
      // Guard site URL against SSRF
      await validateUrlForSsrf(siteUrl);

      const res = await fetch(siteUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8"
        },
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        logger.debug({ domain: norm, status: res.status }, "OfficialWebsiteLogoProvider: Site fetch returned non-OK");
        return null;
      }

      const html = await res.text();
      const $ = cheerio.load(html);
      const candidates: Candidate[] = [];

      // 1. JSON-LD Organization.logo / Corporation.logo / Brand.logo (Score: 100)
      $('script[type="application/ld+json"]').each((_, el) => {
        try {
          const json = JSON.parse($(el).html() || "{}");
          const items = Array.isArray(json) ? json : [json];
          for (const item of items) {
            const logo = item.logo || item.brand?.logo || item.organization?.logo;
            if (typeof logo === "string" && logo) {
              candidates.push({ url: this.resolveUrl(logo, siteUrl), score: 100 });
            } else if (typeof logo === "object" && logo?.url) {
              candidates.push({ url: this.resolveUrl(logo.url, siteUrl), score: 100 });
            }
          }
        } catch {}
      });

      // 2. Header logo / Header IMG (Score: 95)
      $("header img, nav img, #header img, .header img, #logo img, .logo img").each((_, el) => {
        const src = $(el).attr("src") || $(el).attr("data-src");
        if (src) {
          candidates.push({ url: this.resolveUrl(src, siteUrl), score: 95 });
        }
      });

      // 3. Matching company name logo (Score: 92)
      if (companyName) {
        const cleanComp = companyName.toLowerCase().split(" ")[0];
        $("img").each((_, el) => {
          const alt = ($(el).attr("alt") || "").toLowerCase();
          const src = $(el).attr("src") || $(el).attr("data-src");
          if (src && cleanComp && alt.includes(cleanComp)) {
            candidates.push({ url: this.resolveUrl(src, siteUrl), score: 92 });
          }
        });
      }

      // 4. Class / ID containing "logo" (Score: 88)
      $('img[class*="logo" i], img[id*="logo" i], img[src*="logo" i]').each((_, el) => {
        const src = $(el).attr("src") || $(el).attr("data-src");
        if (src) {
          candidates.push({ url: this.resolveUrl(src, siteUrl), score: 88 });
        }
      });

      // 5. Favicon / Apple-touch-icon (Score: 80 - fallback)
      $('link[rel="apple-touch-icon"], link[rel="icon"], link[rel="shortcut icon"]').each((_, el) => {
        const href = $(el).attr("href");
        if (href) {
          candidates.push({ url: this.resolveUrl(href, siteUrl), score: 80 });
        }
      });

      // Sort by highest score candidate
      candidates.sort((a, b) => b.score - a.score);

      // Validate top candidates sequentially; require score >= 80 for acceptance
      for (const cand of candidates) {
        if (!cand.url || cand.score < 80) continue;
        if (this.isForbiddenCandidate(cand.url)) continue;

        const validation = await LogoValidator.validateAndDownloadLogo(cand.url);
        if (validation.isValid) {
          logger.info({ domain: norm, url: cand.url, score: cand.score }, "[OfficialWebsiteLogoProvider] Resolved logo");
          return {
            url: cand.url,
            provider: "official_website",
            verified: true,
            confidence: cand.score,
            checksum: validation.checksum,
            mimeType: validation.mimeType,
            width: validation.width,
            height: validation.height,
            buffer: validation.buffer,
          };
        }
      }

      return null;
    } catch (err: any) {
      logger.debug({ domain: norm, err: err.message }, "OfficialWebsiteLogoProvider fetch failed");
      return null;
    }
  }

  private resolveUrl(relativeOrAbsolute: string, baseUrl: string): string {
    try {
      return new URL(relativeOrAbsolute, baseUrl).toString();
    } catch {
      return "";
    }
  }

  private isForbiddenCandidate(url: string): boolean {
    if (!url) return true;
    const lower = url.toLowerCase();
    
    // Strict Rule: Reject known non-logo / wrong-logo patterns
    const forbiddenPatterns = [
      "kfintech", "linkintime", "bigshare", "cameo", "purva", "masserv", // Registrars
      "nseindia", "bseindia", "sebi", // Exchanges & Regulators
      "groww", "chittorgarh", "ipoji", "investorgain", "ipowatch", "moneycontrol", // Aggregators & News
      "facebook", "twitter", "linkedin", "instagram", "youtube", // Social Media
      "award", "certification", "iso", "partner", "hero", "banner", "slider", "factory", "team", "office", "product", "gallery" // Non-logo assets
    ];

    return forbiddenPatterns.some(p => lower.includes(p));
  }
}

