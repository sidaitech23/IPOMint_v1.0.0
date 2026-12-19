import fs from "fs";
import path from "path";
import {
  normalizeDomain,
  validateDomain,
  getCompanyInitials,
} from "./domainUtils";
import { LogoResult } from "./LogoProvider";
import { LogoDevProvider } from "./LogoDevProvider";
import { BrandfetchProvider } from "./BrandfetchProvider";
import { OfficialWebsiteLogoProvider } from "./OfficialWebsiteLogoProvider";
import { LogoStorageService } from "./LogoStorageService";
import { db, companiesTable, companyLogosTable, iposTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { logger } from "../../lib/logger";

const logoDev = new LogoDevProvider();
const brandfetch = new BrandfetchProvider();
const officialWebsite = new OfficialWebsiteLogoProvider();

// Active resolution queue for job deduplication
const activeResolutionJobs = new Set<string>();

export const LOGO_PROVIDER_PRIORITY = [
  "manual",
  "stored",
  "logo_dev",
  "brandfetch",
  "official_website",
  "initials"
] as const;

export interface IpoLogoRecord {
  id: string;
  name: string;
  companyId?: string | null;
  companyDomain?: string | null;
  domainVerified?: boolean | null;
  domainConfidence?: number | null;
  officialWebsite?: string | null;
  logoSource?: string | null;
  logoVerified?: boolean | null;
  logoConfidence?: number | null;
  manualLogoLocked?: boolean | null;
  manualLogoUrl?: string | null;
  logoUrl?: string | null;
  isCuratedManual?: boolean;
}

/**
 * Resolves company logo with strict 6-tier source priority:
 *   1. Verified manually approved company logo (manual lock)
 *   2. Previously validated logo stored in persistent storage / company_logos
 *   3. Logo.dev using verified canonical domain (requires domain_verified === true)
 *   4. Brandfetch using verified canonical domain
 *   5. Official company website logo/favicon from verified website
 *   6. Existing two-letter company initials (fallback)
 */
export async function resolveCompanyLogoAsync(
  ipo: IpoLogoRecord,
  options: { forceRefresh?: boolean; dryRun?: boolean } = {}
): Promise<LogoResult> {
  const companyId = ipo.companyId || ipo.id;
  const companyName = ipo.name;

  // Deduplication check: prevent duplicate concurrent resolution jobs for same company
  if (activeResolutionJobs.has(companyId)) {
    logger.info({ companyId, company: companyName }, "[LogoResolver] Active resolution job already in progress; deduplicating");
    return {
      url: null,
      provider: "initials",
      verified: false,
      confidence: 0,
      fallback: getCompanyInitials(companyName),
    };
  }

  activeResolutionJobs.add(companyId);
  try {
    return await executeResolveCompanyLogo(ipo, options);
  } finally {
    activeResolutionJobs.delete(companyId);
  }
}

async function executeResolveCompanyLogo(
  ipo: IpoLogoRecord,
  options: { forceRefresh?: boolean; dryRun?: boolean } = {}
): Promise<LogoResult> {
  const companyId = ipo.companyId || ipo.id;
  const companyName = ipo.name;

  // 1. TIER 1: Verified manually approved company logo (MANUAL LOCKED)
  if (ipo.manualLogoLocked && ipo.manualLogoUrl) {
    logger.info({ companyId, company: companyName }, "[LogoResolver] TIER 1: Using locked manual logo override");
    return {
      url: ipo.manualLogoUrl,
      provider: "manual",
      verified: true,
      confidence: 100,
    };
  }

  // Check if company record has manual override in DB
  if (ipo.companyId) {
    const [compRecord] = await db
      .select()
      .from(companiesTable)
      .where(eq(companiesTable.id, ipo.companyId))
      .limit(1);

    if (compRecord) {
      // Canonical persisted evidence supersedes stale caller snapshots.
      ipo = { ...ipo, companyDomain: compRecord.companyDomain,
        domainVerified: compRecord.domainVerified,
        domainConfidence: compRecord.domainConfidence };
    }

    if ((compRecord as any)?.manualLogoLocked && compRecord?.logoUrl) {
      logger.info({ companyId, company: companyName }, "[LogoResolver] TIER 1: Using locked manual logo from companies table");
      return {
        url: compRecord.logoUrl,
        provider: "manual",
        verified: true,
        confidence: 100,
      };
    }
  }

  // 2. TIER 2: Previously validated logo stored in managed object storage / company_logos table
  if (!options.forceRefresh) {
    // Check company_logos table for active verified asset
    const storedRows = await db
      .select()
      .from(companyLogosTable)
      .where(
        and(
          eq(companyLogosTable.companyId, companyId),
          eq(companyLogosTable.verificationStatus, "verified")
        )
      )
      .orderBy(desc(companyLogosTable.lastCheckedAt))
      .limit(1);

    if (storedRows.length > 0 && storedRows[0].cachedLogoUrl &&
        (!storedRows[0].cachedLogoUrl.startsWith("/api/logo/files/") ||
          fs.existsSync(path.join(LogoStorageService.getStorageDir(), path.basename(storedRows[0].cachedLogoUrl))))) {
      const row = storedRows[0];
      logger.info(
        { companyId, domain: row.companyDomain, source: row.source },
        "[LogoResolver] TIER 2: Using previously validated stored logo"
      );
      return {
        url: row.cachedLogoUrl || row.logoUrl,
        provider: (row.source as any) || "logo_dev",
        verified: true,
        confidence: row.confidenceScore ? Math.round(row.confidenceScore) : 95,
        checksum: row.checksum || undefined,
        mimeType: row.mimeType || undefined,
        width: row.width || undefined,
        height: row.height || undefined,
      };
    }

    // Check disk storage lookup
    const diskStored = LogoStorageService.lookupByCompanyId(companyId);
    if (diskStored && diskStored.publicUrl) {
      logger.info(
        { companyId, filename: diskStored.filename },
        "[LogoResolver] TIER 2: Using disk-stored validated logo"
      );
      return {
        url: diskStored.publicUrl,
        provider: (diskStored.source as any) || "logo_dev",
        verified: true,
        confidence: 95,
        checksum: diskStored.checksum,
        mimeType: diskStored.mimeType,
        width: diskStored.width,
        height: diskStored.height,
      };
    }
  }

  // DOMAIN VERIFICATION GATE:
  // Strictly enforce that automated providers are NEVER queried unless domain is verified
  const rawDomain = ipo.companyDomain ? normalizeDomain(ipo.companyDomain) : null;
  const isVerifiedDomain = Boolean(
    rawDomain &&
    validateDomain(rawDomain) &&
    ipo.domainVerified === true &&
    (ipo.domainConfidence ?? 0) >= 80
  );

  if (!isVerifiedDomain || !rawDomain) {
    const initials = getCompanyInitials(companyName);
    logger.info(
      { company: companyName, domain: rawDomain, verified: ipo.domainVerified },
      "[LogoResolver] Domain not verified. Strictly falling back to 2-letter initials."
    );
    return {
      url: null,
      provider: "initials",
      verified: false,
      confidence: 0,
      fallback: initials,
    };
  }

  const domain = rawDomain;
  logger.info({ company: companyName, domain }, "[LogoResolver] Domain verified. Attempting candidate providers.");

  let candidateResult: LogoResult | null = null;

  // 3. TIER 3: Logo.dev using verified canonical domain
  try {
    const ldResult = await logoDev.getLogo(domain);
    if (ldResult && ldResult.url && ldResult.buffer) {
      logger.info({ company: companyName, domain, provider: "logo_dev" }, "[LogoResolver] TIER 3: Candidate resolved via Logo.dev");
      candidateResult = ldResult;
    }
  } catch (err: any) {
    logger.debug({ domain, err: err.message }, "[LogoResolver] Logo.dev attempt failed");
  }

  // 4. TIER 4: Brandfetch using verified canonical domain (fallback if Logo.dev missed)
  if (!candidateResult) {
    try {
      const bfResult = await brandfetch.getLogo(domain);
      if (bfResult && bfResult.url && bfResult.buffer) {
        logger.info({ company: companyName, domain, provider: "brandfetch" }, "[LogoResolver] TIER 4: Candidate resolved via Brandfetch");
        candidateResult = bfResult;
      }
    } catch (err: any) {
      logger.debug({ domain, err: err.message }, "[LogoResolver] Brandfetch attempt failed");
    }
  }

  // 5. TIER 5: Official website logo or favicon from verified company website
  if (!candidateResult) {
    try {
      const officialResult = await officialWebsite.getLogo(domain, companyName);
      if (officialResult && officialResult.url && officialResult.buffer && (officialResult.confidence ?? 0) >= 80) {
        logger.info(
          { company: companyName, domain, provider: "official_website" },
          "[LogoResolver] TIER 5: Candidate resolved via Official Website"
        );
        candidateResult = officialResult;
      }
    } catch (err: any) {
      logger.debug({ domain, err: err.message }, "[LogoResolver] Official Website attempt failed");
    }
  }

  // If candidate was successfully resolved and validated, persist to storage and database
  if (candidateResult && candidateResult.buffer && candidateResult.checksum) {
    if (!options.dryRun) {
      try {
        const stored = await LogoStorageService.storeLogo({
          companyId,
          canonicalDomain: domain,
          buffer: candidateResult.buffer,
          checksum: candidateResult.checksum,
          mimeType: candidateResult.mimeType || "image/png",
          format: candidateResult.mimeType?.includes("webp") ? "webp" : candidateResult.mimeType?.includes("svg") ? "svg" : "png",
          width: candidateResult.width || 128,
          height: candidateResult.height || 128,
          source: candidateResult.provider,
        });

        const logoId = `${companyId}-${Date.now()}`;

        // Persist into company_logos table
        await db
          .insert(companyLogosTable)
          .values({
            id: logoId,
            companyId,
            ipoId: ipo.id,
            companyDomain: domain,
            logoUrl: candidateResult.url,
            cachedLogoUrl: stored.publicUrl,
            source: candidateResult.provider,
            sourceUrl: candidateResult.url,
            verificationStatus: "verified",
            confidenceScore: candidateResult.confidence,
            checksum: candidateResult.checksum,
            mimeType: candidateResult.mimeType,
            width: candidateResult.width,
            height: candidateResult.height,
            lastCheckedAt: new Date(),
          })
          .onConflictDoNothing();

        // Update companies table
        if (ipo.companyId) {
          await db
            .update(companiesTable)
            .set({
              logoUrl: stored.publicUrl,
              logoSource: candidateResult.provider,
              logoConfidence: candidateResult.confidence,
              updatedAt: new Date(),
            })
            .where(eq(companiesTable.id, ipo.companyId));
        }

        // Update ipos table
        await db
          .update(iposTable)
          .set({
            logoUrl: stored.publicUrl,
            logoSource: candidateResult.provider,
            logoVerified: true,
            logoLastChecked: new Date(),
          })
          .where(eq(iposTable.id, ipo.id));

        // Invalidate IPO cache so mobile and API immediately serve the updated asset
        try {
          const { clearIpoCache } = await import("../../routes/ipos");
          clearIpoCache();
        } catch {
          // Ignore if circular import during early boot
        }

        return {
          url: stored.publicUrl,
          provider: candidateResult.provider,
          verified: true,
          confidence: candidateResult.confidence,
          checksum: candidateResult.checksum,
          mimeType: candidateResult.mimeType,
          width: candidateResult.width,
          height: candidateResult.height,
        };
      } catch (persistErr: any) {
        logger.warn({ err: persistErr.message, companyId }, "[LogoResolver] Failed to persist logo to DB/storage");
      }
    }

    return {
      url: candidateResult.url,
      provider: candidateResult.provider,
      verified: true,
      confidence: candidateResult.confidence,
    };
  }

  // 6. TIER 6: Providers exhausted — preserve verified domain, audit failure, and fallback to 2-letter initials
  const fallbackInitials = getCompanyInitials(companyName);
  logger.info({ company: companyName, domain, fallbackInitials }, "[LogoResolver] TIER 6: Providers exhausted. Domain remains verified; falling back to initials.");

  if (isVerifiedDomain && domain && !options.dryRun) {
    try {
      await db
        .insert(companyLogosTable)
        .values({
          id: `logo_fail_${companyId}_${Date.now()}`,
          companyId,
          ipoId: ipo.id,
          companyDomain: domain,
          logoUrl: null,
          cachedLogoUrl: null,
          source: "provider_exhausted",
          verificationStatus: "provider_failed",
          confidenceScore: 0,
          lastCheckedAt: new Date(),
        })
        .onConflictDoNothing();
    } catch {
      // Suppress failure audit record error
    }
  }

  return {
    url: null,
    provider: "initials",
    verified: false,
    confidence: 0,
    fallback: fallbackInitials,
  };
}

/**
 * Fast synchronous mapper for instant API response rendering without waiting on network I/O
 */
export function resolveIpoLogo(ipo: {
  id: string;
  name: string;
  companyDomain?: string | null;
  logoSource?: string | null;
  logo_source?: string | null;
  logoVerified?: boolean | null;
  logo_verified?: boolean | null;
  logoConfidence?: number | null;
  logo_confidence?: number | null;
  logoUrl?: string | null;
  logo_url?: string | null;
}): LogoResult {
  const verifiedFlag = Boolean(ipo.logoVerified ?? ipo.logo_verified);
  const urlVal = ipo.logoUrl ?? ipo.logo_url ?? null;
  const confVal = ipo.logoConfidence ?? ipo.logo_confidence;
  const srcVal = ipo.logoSource ?? ipo.logo_source;

  const isVerified = Boolean(
    verifiedFlag &&
    (confVal == null || confVal >= 80) &&
    urlVal &&
    !urlVal.includes("initials")
  );

  if (isVerified && urlVal) {
    return {
      url: urlVal,
      provider: (srcVal as any) || "logo_dev",
      verified: true,
      confidence: confVal || 90,
    };
  }

  return {
    url: null,
    provider: "initials",
    verified: false,
    confidence: 0,
    fallback: getCompanyInitials(ipo.name),
  };
}

export class LogoResolver {
  public static resolveAndSaveLogo = resolveCompanyLogoAsync;
  public static resolveCompanyLogoAsync = resolveCompanyLogoAsync;
  public static resolveIpoLogo = resolveIpoLogo;
}
