import { normalizeDomain, validateDomain } from "../../services/logo/domainUtils";

export interface LogoProviderResult {
  url: string | null;
  domain: string | null;
  verified: boolean;
  confidence: number;
  source: string;
}

export class LogoDevProvider {
  static readonly sourceName = "Logo.dev Verified Domain Provider";

  static async fetchLogo(domain: string): Promise<LogoProviderResult | null> {
    const cleanDomain = normalizeDomain(domain);
    if (!cleanDomain || !validateDomain(cleanDomain)) return null;

    try {
      const apiKey = process.env.LOGO_DEV_API_KEY || process.env.LOGO_DEV_PUBLISHABLE_KEY || "";
      if (!apiKey) return null;
      const logoUrl = `https://img.logo.dev/${cleanDomain}?token=${apiKey}`;

      const res = await fetch(logoUrl, {
        method: "GET",
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok && res.headers.get("content-type")?.startsWith("image/")) {
        return {
          url: logoUrl,
          domain: cleanDomain,
          verified: true,
          confidence: 95,
          source: this.sourceName,
        };
      }
    } catch {
      // Non-fatal error
    }

    return null;
  }
}
