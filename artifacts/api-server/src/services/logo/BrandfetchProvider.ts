import { normalizeDomain, validateDomain } from "./domainUtils";
import { LogoResult, ILogoProvider } from "./LogoProvider";
import { LogoValidator } from "./LogoValidator";
import { logger } from "../../lib/logger";

export class BrandfetchProvider implements ILogoProvider {
  getLogoUrl(domain: string): string | null {
    const norm = normalizeDomain(domain);
    if (!validateDomain(norm)) {
      return null;
    }
    
    const clientId = process.env.BRANDFETCH_CLIENT_ID || "";
    // Note: Brandfetch CDN supports ?c= client parameter for CDN requests.
    return `https://cdn.brandfetch.io/domain/${norm}${clientId ? `?c=${clientId}` : ""}`;
  }

  async getLogo(domain: string): Promise<LogoResult | null> {
    const url = this.getLogoUrl(domain);
    if (!url) return null;

    try {
      const validation = await LogoValidator.validateAndDownloadLogo(url);
      if (!validation.isValid) {
        return null;
      }

      return {
        url,
        provider: "brandfetch",
        verified: true,
        confidence: 88,
        checksum: validation.checksum,
        mimeType: validation.mimeType,
        width: validation.width,
        height: validation.height,
        buffer: validation.buffer,
      };
    } catch {
      return null;
    }
  }

  /**
   * Performs Brand Search against Brandfetch search endpoint.
   */
  async searchBrand(companyName: string): Promise<{ domain: string; name: string } | null> {
    try {
      const clientId = process.env.BRANDFETCH_CLIENT_ID || "";
      if (!clientId) {
        logger.warn("BrandfetchProvider: BRANDFETCH_CLIENT_ID is not configured");
        return null;
      }
      
      const cleanName = companyName
        .toLowerCase()
        .replace(/\b(ipo|limited|ltd|private|pvt|india|corporation|corp|co|company|industries|finance|financial|services|solutions|holdings)\b/gi, "")
        .replace(/[^a-z0-9]/gi, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (!cleanName) return null;
      
      const url = `https://api.brandfetch.io/v2/search/${encodeURIComponent(cleanName)}?c=${encodeURIComponent(clientId)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      
      const results = await res.json();
      if (!Array.isArray(results) || results.length === 0) return null;
      
      // Return the first match with domain
      for (const item of results) {
        if (item.domain) {
          return {
            domain: normalizeDomain(item.domain),
            name: item.name
          };
        }
      }
      return null;
    } catch (err: any) {
      logger.debug({ err: err.message, companyName }, "BrandfetchProvider Search API query failed");
      return null;
    }
  }
}
