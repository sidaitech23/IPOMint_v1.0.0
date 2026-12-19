export interface LogoResult {
  url: string | null;
  provider: "manual" | "logo_dev" | "logo.dev" | "brandfetch" | "official_website" | "official" | "initials" | "fallback";
  verified: boolean;
  confidence: number;
  fallback?: string;
  checksum?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  buffer?: Buffer;
  errorReason?: string;
}

export interface ILogoProvider {
  getLogoUrl(domain: string): string | null;
  getLogo?(domain: string, companyName?: string): Promise<LogoResult | null>;
}

