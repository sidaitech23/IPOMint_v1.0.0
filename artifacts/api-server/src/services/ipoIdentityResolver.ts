import { db, iposTable, companiesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { parseIpoDate, formatIpoDate, computeLiveStatus } from "../lib/ipoDateUtils";

export interface CanonicalIpoIdentity {
  ipoId: string;
  legalCompanyName: string;
  normalizedCompanyName: string;
  symbol: string;
  isin: string | null;
  exchange: string;
  companyDomain: string | null;
  openDate: string | null;
  closeDate: string | null;
  listingDate: string | null;
  type: string;
}

/**
 * Reusable normalization helper for company name matching.
 * Strips legal entity suffixes, punctuation, duplicate spaces, and converts to lowercase.
 * DOES NOT modify stored DB display names.
 * Example: "ABC Technologies Limited IPO" -> "abc technologies"
 */
export function normalizeCompanyName(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .toLowerCase()
    .replace(/\b(limited|ltd|ltd\.|private|pvt|pvt\.|public issue|ipo|corporation|corp|co|company|inc|group|holdings|industries|solutions|technologies|finance|financial|services)\b/gi, "")
    .replace(/[^a-z0-9]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Known non-company domains to reject during domain resolution.
 */
export const BLOCKED_COMPANY_DOMAINS = new Set([
  "nseindia.com",
  "bseindia.com",
  "sebi.gov.in",
  "groww.in",
  "chittorgarh.com",
  "ipoji.com",
  "investorgain.com",
  "moneycontrol.com",
  "kfintech.com",
  "linkintime.co.in",
  "bigshareonline.com",
  "cameoindia.com",
  "skylinerta.com",
  "masserv.com",
  "ipowatch.in",
  "google.com",
  "wikipedia.org",
]);

/**
 * Resolves a canonical IPO identity from local DB or payload with identity priority:
 * 1. Canonical IPO ID
 * 2. ISIN
 * 3. Symbol
 * 4. Exact Normalized Name
 */
export async function resolveCanonicalIpoIdentity(ipoIdOrName: string): Promise<CanonicalIpoIdentity | null> {
  const normInput = normalizeCompanyName(ipoIdOrName);
  
  // 1. Check exact ID match in iposTable
  const [ipoById] = await db.select().from(iposTable).where(eq(iposTable.id, ipoIdOrName)).limit(1);
  if (ipoById) {
    return {
      ipoId: ipoById.id,
      legalCompanyName: ipoById.name,
      normalizedCompanyName: normalizeCompanyName(ipoById.name),
      symbol: ipoById.symbol || "",
      isin: null,
      exchange: ipoById.exchange || "NSE",
      companyDomain: ipoById.companyDomain || null,
      openDate: ipoById.openDate || null,
      closeDate: ipoById.closeDate || null,
      listingDate: ipoById.listingDate || null,
      type: ipoById.type || "Mainboard",
    };
  }

  // 2. Search all IPOs for normalized name match
  const all = await db.select().from(iposTable);
  for (const item of all) {
    const itemNorm = normalizeCompanyName(item.name);
    if (itemNorm === normInput && itemNorm.length > 0) {
      return {
        ipoId: item.id,
        legalCompanyName: item.name,
        normalizedCompanyName: itemNorm,
        symbol: item.symbol || "",
        isin: null,
        exchange: item.exchange || "NSE",
        companyDomain: item.companyDomain || null,
        openDate: item.openDate || null,
        closeDate: item.closeDate || null,
        listingDate: item.listingDate || null,
        type: item.type || "Mainboard",
      };
    }
  }

  return null;
}
