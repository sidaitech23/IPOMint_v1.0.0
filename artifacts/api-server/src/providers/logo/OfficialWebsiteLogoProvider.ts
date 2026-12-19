import { normalizeDomain, validateDomain } from "../../services/logo/domainUtils";
import { LogoProviderResult } from "./LogoDevProvider";
import * as cheerio from "cheerio";

export class OfficialWebsiteLogoProvider {
  static readonly sourceName = "Official Company Website Provider";

  static async fetchLogo(domain: string): Promise<LogoProviderResult | null> {
    const cleanDomain = normalizeDomain(domain);
    if (!cleanDomain || !validateDomain(cleanDomain)) return null;

    try {
      const targetUrl = `https://${cleanDomain}`;
      const res = await fetch(targetUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const html = await res.text();
        const $ = cheerio.load(html);

        let candidate: string | null = null;
        $("link[rel*='icon'], link[rel='apple-touch-icon']").each((_, el) => {
          const href = $(el).attr("href");
          if (href && !candidate) {
            candidate = href.startsWith("http") ? href : `https://${cleanDomain}/${href.replace(/^\//, "")}`;
          }
        });

        if (candidate) {
          return {
            url: candidate,
            domain: cleanDomain,
            verified: true,
            confidence: 85,
            source: this.sourceName,
          };
        }
      }
    } catch {
      // Non-fatal error
    }

    return null;
  }
}
