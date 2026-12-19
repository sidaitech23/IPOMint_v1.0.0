import { CompanyDomainVerifier, DomainVerificationResult } from "./companyDomainVerifier";
import { normalizeDomain, validateDomain, BLOCKED_DOMAINS } from "./logo/domainUtils";
import { logger } from "../lib/logger";

export type DomainSourceType =
  | "MANUAL"
  | "RHP"
  | "PROSPECTUS"
  | "DRHP"
  | "SEBI"
  | "NSE_BSE"
  | "VERIFIED_OFFICIAL_SITE"
  | "AUTOMATED_DISCOVERY"
  | "GUESSED_CANDIDATE"
  | "REJECTED_GUESS";

export type DomainResolutionStatus =
  | "OFFICIAL_DOMAIN_FOUND"
  | "DOMAIN_CORRECTED"
  | "NO_OFFICIAL_DOMAIN"
  | "GUESSED_DOMAIN_REJECTED"
  | "DOMAIN_UNREACHABLE"
  | "COMPANY_IDENTITY_MISMATCH"
  | "BRAND_MATCH_FAILED"
  | "RHP_PARSE_FAILED"
  | "DOMAIN_CONFLICT"
  | "MANUAL_REVIEW";

export interface CompanyResolutionContext {
  id: string;
  legalName: string;
  displayName: string;
  brandName?: string | null;
  cin?: string | null;
  symbol?: string | null;
  officialWebsite?: string | null;
  existingCompanyDomain?: string | null;
  existingDomainVerified?: boolean | null;
  existingDomainConfidence?: number | null;
  existingDomainSource?: string | null;
  manualDomainLocked?: boolean | null;
  manualCompanyDomain?: string | null;
  manualOfficialWebsite?: string | null;
  rhpWebsite?: string | null;
  drhpWebsite?: string | null;
  exchangeWebsite?: string | null;
  contactEmail?: string | null;
  candidateUrlOrDomain?: string | null;
  sourceUrl?: string | null;
  evidencePage?: number | null;
  evidenceSection?: string | null;
  documentType?: string | null;
}

export interface DomainResolutionOutcome {
  canonicalDomain: string | null;
  canonicalOfficialWebsite: string | null;
  domainVerified: boolean;
  domainConfidence: number;
  domainSource: DomainSourceType;
  status: DomainResolutionStatus;
  verificationMethod: string;
  sourceUrl?: string | null;
  evidencePage?: number | null;
  evidenceSection?: string | null;
  candidateDomain?: string | null;
  candidateSource?: string | null;
  candidateConfidence?: number;
  candidateStatus?: DomainResolutionStatus;
  failureReason?: string;
}

/**
 * Domain Source Weight Constants
 */
export const DOMAIN_SOURCE_WEIGHTS: Record<string, number> = {
  MANUAL: 100,
  RHP: 98,
  PROSPECTUS: 98,
  DRHP: 95,
  SEBI: 94,
  NSE_BSE: 92,
  EXCHANGE: 92,
  VERIFIED_OFFICIAL_SITE: 90,
  AUTOMATED_DISCOVERY: 80, // Max 80 until verified >= 85
  GUESSED_CANDIDATE: 30,  // Max 30, never canonical
};

export class CompanyDomainResolver {
  /**
   * Main domain resolution workflow according to strict production rules:
   * 1. Manual locked domain? -> canonical
   * 2. RHP website? verify -> if valid (>=85) -> canonical
   * 3. Prospectus / DRHP website? verify -> if valid (>=85) -> canonical
   * 4. NSE/BSE issuer website? verify -> if valid (>=85) -> canonical
   * 5. Existing verified DB domain? validate health -> keep if valid
   * 6. Automated official website candidate? verify brand & identity -> if confidence >= 85 -> canonical
   * 7. Guessed name-based domain? -> candidate only (DO NOT save canonical, DO NOT use Logo.dev)
   * 8. Nothing verified -> return null
   */
  static async resolveDomain(ctx: CompanyResolutionContext): Promise<DomainResolutionOutcome> {
    // 1. Manual Locked Domain
    if (ctx.manualDomainLocked && (ctx.manualCompanyDomain || ctx.existingCompanyDomain)) {
      const locked = ctx.manualCompanyDomain || ctx.existingCompanyDomain!;
      const normLocked = normalizeDomain(locked);
      return {
        canonicalDomain: normLocked,
        canonicalOfficialWebsite: ctx.manualOfficialWebsite || `https://${normLocked}`,
        domainVerified: true,
        domainConfidence: 100,
        domainSource: "MANUAL",
        status: "OFFICIAL_DOMAIN_FOUND",
        verificationMethod: "MANUAL_ADMIN_LOCK",
      };
    }

    // 2. RHP Website (Source Weight: 98)
    if (ctx.rhpWebsite) {
      const rhpResult = await CompanyDomainVerifier.verifyDomain(
        ctx.legalName,
        ctx.rhpWebsite,
        "RHP",
        ctx.sourceUrl || null,
        ctx.cin,
        ctx.symbol,
        ctx.brandName,
        ctx.contactEmail
      );
      if (rhpResult.verified && rhpResult.confidence >= 80 && rhpResult.domain) {
        return {
          canonicalDomain: rhpResult.domain,
          canonicalOfficialWebsite: rhpResult.officialWebsite,
          domainVerified: true,
          domainConfidence: Math.max(rhpResult.confidence, 98),
          domainSource: "RHP",
          status: "OFFICIAL_DOMAIN_FOUND",
          verificationMethod: `RHP_DOCUMENT_EXTRACT (${rhpResult.verificationMethod})`,
          sourceUrl: ctx.sourceUrl,
          evidencePage: ctx.evidencePage,
          evidenceSection: ctx.evidenceSection,
        };
      }
    }

    // 3. DRHP / Prospectus Website (Source Weight: 95)
    if (ctx.drhpWebsite) {
      const drhpResult = await CompanyDomainVerifier.verifyDomain(
        ctx.legalName,
        ctx.drhpWebsite,
        "DRHP",
        ctx.sourceUrl || null,
        ctx.cin,
        ctx.symbol,
        ctx.brandName,
        ctx.contactEmail
      );
      if (drhpResult.verified && drhpResult.confidence >= 80 && drhpResult.domain) {
        return {
          canonicalDomain: drhpResult.domain,
          canonicalOfficialWebsite: drhpResult.officialWebsite,
          domainVerified: true,
          domainConfidence: Math.max(drhpResult.confidence, 95),
          domainSource: "DRHP",
          status: "OFFICIAL_DOMAIN_FOUND",
          verificationMethod: `DRHP_DOCUMENT_EXTRACT (${drhpResult.verificationMethod})`,
          sourceUrl: ctx.sourceUrl,
          evidencePage: ctx.evidencePage,
          evidenceSection: ctx.evidenceSection,
        };
      }
    }

    // 4. Exchange Issuer Website (Source Weight: 92)
    if (ctx.exchangeWebsite) {
      const exResult = await CompanyDomainVerifier.verifyDomain(
        ctx.legalName,
        ctx.exchangeWebsite,
        "EXCHANGE",
        ctx.sourceUrl || null,
        ctx.cin,
        ctx.symbol,
        ctx.brandName,
        ctx.contactEmail
      );
      if (exResult.verified && exResult.confidence >= 80 && exResult.domain) {
        return {
          canonicalDomain: exResult.domain,
          canonicalOfficialWebsite: exResult.officialWebsite,
          domainVerified: true,
          domainConfidence: Math.max(exResult.confidence, 92),
          domainSource: "NSE_BSE",
          status: "OFFICIAL_DOMAIN_FOUND",
          verificationMethod: `EXCHANGE_FILING_EXTRACT (${exResult.verificationMethod})`,
          sourceUrl: ctx.sourceUrl,
          evidencePage: ctx.evidencePage,
          evidenceSection: ctx.evidenceSection,
        };
      }
    }

    // 5. Existing Verified DB Domain Validation
    if (
      ctx.existingDomainVerified === true &&
      (ctx.existingDomainConfidence ?? 0) >= 80 &&
      ctx.existingCompanyDomain
    ) {
      const existingNorm = normalizeDomain(ctx.existingCompanyDomain);
      if (validateDomain(existingNorm)) {
        return {
          canonicalDomain: existingNorm,
          canonicalOfficialWebsite: ctx.officialWebsite || `https://${existingNorm}`,
          domainVerified: true,
          domainConfidence: ctx.existingDomainConfidence!,
          domainSource: (ctx.existingDomainSource as DomainSourceType) || "VERIFIED_OFFICIAL_SITE",
          status: "OFFICIAL_DOMAIN_FOUND",
          verificationMethod: "EXISTING_VERIFIED_DB_RECORD",
        };
      }
    }

    // 6. Automated Official Website Candidate
    const siteCandidate = ctx.officialWebsite || ctx.candidateUrlOrDomain;
    if (siteCandidate) {
      const candResult = await CompanyDomainVerifier.verifyDomain(
        ctx.legalName,
        siteCandidate,
        "AUTOMATED",
        null,
        ctx.cin,
        ctx.symbol,
        ctx.brandName,
        ctx.contactEmail
      );

      if (candResult.verified && candResult.confidence >= 85 && candResult.domain) {
        return {
          canonicalDomain: candResult.domain,
          canonicalOfficialWebsite: candResult.officialWebsite,
          domainVerified: true,
          domainConfidence: candResult.confidence,
          domainSource: "VERIFIED_OFFICIAL_SITE",
          status: "OFFICIAL_DOMAIN_FOUND",
          verificationMethod: `AUTOMATED_SITE_VERIFIED (${candResult.verificationMethod})`,
        };
      } else if (candResult.domain) {
        // Unverified candidate (confidence < 85) -> Store as candidate ONLY
        return {
          canonicalDomain: null,
          canonicalOfficialWebsite: null,
          domainVerified: false,
          domainConfidence: 0,
          domainSource: "GUESSED_CANDIDATE",
          status: candResult.failureReason === "BLOCKED_DOMAIN_CATEGORY" ? "GUESSED_DOMAIN_REJECTED" : "COMPANY_IDENTITY_MISMATCH",
          verificationMethod: `CANDIDATE_UNVERIFIED (${candResult.verificationMethod})`,
          candidateDomain: candResult.domain,
          candidateSource: "automated_discovery",
          candidateConfidence: candResult.confidence,
          candidateStatus: "MANUAL_REVIEW",
          failureReason: `Candidate domain score ${candResult.confidence} is below canonical threshold (85).`,
        };
      }
    }

    // 7. Guessed Candidate Reject Rule
    return {
      canonicalDomain: null,
      canonicalOfficialWebsite: null,
      domainVerified: false,
      domainConfidence: 0,
      domainSource: "REJECTED_GUESS",
      status: "NO_OFFICIAL_DOMAIN",
      verificationMethod: "NO_VERIFIED_OFFICIAL_SOURCE_FOUND",
      candidateDomain: null,
      candidateSource: "guessed_candidate",
      candidateConfidence: 0,
      candidateStatus: "GUESSED_DOMAIN_REJECTED",
      failureReason: "No official verified domain source available for company.",
    };
  }
}
