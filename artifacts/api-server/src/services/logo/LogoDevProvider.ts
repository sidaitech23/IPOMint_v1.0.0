import { normalizeDomain, validateDomain } from "./domainUtils";
import { ILogoProvider, LogoResult } from "./LogoProvider";
import { LogoValidator } from "./LogoValidator";
import { logger } from "../../lib/logger";

export class LogoDevProvider implements ILogoProvider {
  getLogoUrl(domain: string): string | null {
    const norm = normalizeDomain(domain);
    if (!validateDomain(norm)) {
      return null;
    }
    
    const token = process.env.LOGO_DEV_PUBLISHABLE_KEY || process.env.LOGO_DEV_TOKEN || "";
    if (!token) return null;
    return `https://img.logo.dev/${norm}?token=${encodeURIComponent(token)}&size=128&format=png`;
  }

  async getLogo(domain: string): Promise<LogoResult | null> {
    const norm = normalizeDomain(domain);
    if (!validateDomain(norm)) {
      return null;
    }

    const token = process.env.LOGO_DEV_PUBLISHABLE_KEY || process.env.LOGO_DEV_TOKEN || "";
    if (!token) return null;
    const authFetchUrl = `https://img.logo.dev/${norm}?token=${encodeURIComponent(token)}&size=128&format=png`;

    try {
      // Validate that Logo.dev actually returns a valid image meeting all security & format constraints
      const validation = await LogoValidator.validateAndDownloadLogo(authFetchUrl);

      if (!validation.isValid) {
        logger.debug({ domain: norm, error: (validation as any).errorReason }, "LogoDevProvider: Validation failed");
        return null;
      }

      return {
        url: authFetchUrl,
        provider: "logo_dev",
        verified: true,
        confidence: 94,
        checksum: validation.checksum,
        mimeType: validation.mimeType,
        width: validation.width,
        height: validation.height,
        buffer: validation.buffer,
      };
    } catch (err: any) {
      logger.debug({ domain: norm, err: err.message }, "LogoDevProvider validation error");
      return null;
    }
  }
}

