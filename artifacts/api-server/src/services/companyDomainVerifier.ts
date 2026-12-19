import { load } from "cheerio";
import { normalizeDomain, validateDomain, BLOCKED_DOMAINS, normalizeCompanyName, isAbbreviationOrSlugMatch } from "./logo/domainUtils";
import { logger } from "../lib/logger";

export interface DomainVerificationResult {
  verified: boolean;
  status: "verified" | "needs_review" | "unverified" | "blocked";
  confidence: number;
  source: string;
  sourceUrl?: string | null;
  domain: string | null;
  officialWebsite: string | null;
  verificationMethod: string;
  failureReason?: string;
}

export class CompanyDomainVerifier {
  /**
   * Multi-signal evidence-based domain verifier with brand name support.
   * Signals:
   *   +50: RHP explicitly lists website
   *   +45: DRHP explicitly lists website
   *   +40: Exchange issuer page
   *   +10: Website HTTP 200 OK resolves
   *   +10: Legal company name match
   *   +10: Brand name match (e.g. Rays of Belief -> Mom's Belief)
   *   +10: Contact email domain match
   *   +10: CIN / Registered address match
   *   +10: Investor / Contact page confirms company
   * Capped at 100. >=80 verified, 50-79 needs_review, <50 unverified.
   */
  static async verifyDomain(
    companyName: string,
    candidateUrlOrDomain: string,
    source: "RHP" | "DRHP" | "SEBI" | "NSE_BSE" | "EXCHANGE" | "AUTOMATED" | "MANUAL" | "VERIFIED_CORPORATE_SITE" | "PROSPECTUS" | "UDRHP" = "AUTOMATED",
    sourceUrl?: string | null,
    cin?: string | null,
    symbol?: string | null,
    brandName?: string | null,
    contactEmail?: string | null
  ): Promise<DomainVerificationResult> {
    if (!candidateUrlOrDomain) {
      return {
        verified: false,
        status: "unverified",
        confidence: 0,
        source,
        sourceUrl: sourceUrl ?? null,
        domain: null,
        officialWebsite: null,
        verificationMethod: "NO_INPUT",
        failureReason: "EMPTY_INPUT",
      };
    }

    const domain = normalizeDomain(candidateUrlOrDomain);
    if (!domain || !validateDomain(domain) || BLOCKED_DOMAINS.has(domain)) {
      return {
        verified: false,
        status: "blocked",
        confidence: 0,
        source,
        sourceUrl: sourceUrl ?? null,
        domain: null,
        officialWebsite: null,
        verificationMethod: "BLOCKED_DOMAIN_CHECK",
        failureReason: BLOCKED_DOMAINS.has(domain) ? "BLOCKED_DOMAIN_CATEGORY" : "INVALID_DOMAIN_STRUCTURE",
      };
    }

    const officialWebsite = candidateUrlOrDomain.startsWith("http")
      ? candidateUrlOrDomain.split("?")[0].split("#")[0]
      : `https://${domain}`;

    if (source === "MANUAL") {
      return {
        verified: true,
        status: "verified",
        confidence: 100,
        source: "MANUAL",
        sourceUrl: sourceUrl ?? null,
        domain,
        officialWebsite,
        verificationMethod: "MANUAL_ADMIN_LOCK",
      };
    }

    let score = 0;
    const signals: string[] = [];

    const isRegulatorySource =
      source === "RHP" ||
      source === "DRHP" ||
      source === "EXCHANGE" ||
      source === "SEBI" ||
      source === "NSE_BSE" ||
      source === "VERIFIED_CORPORATE_SITE";

    // Document Provenance Signals
    if (source === "RHP" || source === "PROSPECTUS") {
      score += 60;
      signals.push("SIGNAL_RHP_EXPLICIT(+60)");
    } else if (source === "DRHP" || source === "UDRHP") {
      score += 55;
      signals.push("SIGNAL_DRHP_EXPLICIT(+55)");
    } else if (source === "EXCHANGE" || source === "NSE_BSE") {
      score += 40;
      signals.push("SIGNAL_EXCHANGE_ISSUER(+40)");
    } else if (source === "SEBI") {
      score += 50;
      signals.push("SIGNAL_SEBI_PROSPECTUS(+50)");
    } else if (source === "VERIFIED_CORPORATE_SITE") {
      score += 35;
      signals.push("SIGNAL_CORPORATE_SITE(+35)");
    }

    // Contact Email Domain Signal (+15)
    let emailMatched = false;
    if (contactEmail && contactEmail.toLowerCase().includes(`@${domain}`)) {
      score += 15;
      emailMatched = true;
      signals.push("SIGNAL_CONTACT_EMAIL_MATCH(+15)");
    }

    // Legal Name Domain Slug Matching (+15)
    let legalMatched = false;
    const cleanLegal = normalizeCompanyName(companyName).replace(/[^a-z0-9]/g, "");
    const domainSlug = domain.split(".")[0].replace(/[^a-z0-9]/g, "");
    if (cleanLegal && (domainSlug === cleanLegal || domainSlug.includes(cleanLegal) || cleanLegal.includes(domainSlug) || isAbbreviationOrSlugMatch(companyName, domainSlug))) {
      score += 15;
      legalMatched = true;
      signals.push("SIGNAL_LEGAL_DOMAIN_MATCH(+15)");
    }

    // Brand Name Domain Matching (+20)
    let brandMatched = false;
    if (brandName) {
      const cleanBrand = normalizeCompanyName(brandName).replace(/[^a-z0-9]/g, "");
      if (cleanBrand && (domainSlug === cleanBrand || domainSlug.includes(cleanBrand) || cleanBrand.includes(domainSlug))) {
        score += 20;
        brandMatched = true;
        signals.push("SIGNAL_BRAND_DOMAIN_MATCH(+20)");
      }
    }

    // HTTP GET Signal Inspection
    let cinMatched = false;
    try {
      const res = await fetch(officialWebsite, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml",
        },
        signal: AbortSignal.timeout(6000),
      });

      if (res.ok) {
        score += 5; // Website HTTP 200 OK resolves
        signals.push("SIGNAL_HTTP_RESOLVES(+5)");

        const html = await res.text();
        const $ = load(html);
        const titleText = ($("title").text() || "").toLowerCase();
        const bodyText = ($.text() || "").slice(0, 8000).toLowerCase();

        const cleanLegalName = normalizeCompanyName(companyName);
        const legalTokens = cleanLegalName.split(/\s+/).filter((t) => t.length > 2);

        // Legal Name Match in website content (+10)
        // Must match at least 70% of distinctive legal tokens (not just any single token like "jewels")
        const matchingTokens = legalTokens.filter((t) => titleText.includes(t) || bodyText.includes(t));
        const isStrongContentMatch = legalTokens.length <= 1
          ? matchingTokens.length === 1
          : matchingTokens.length >= Math.ceil(legalTokens.length * 0.7);

        if (isStrongContentMatch) {
          score += 10;
          if (domainSlug.includes(cleanLegal) || cleanLegal.includes(domainSlug) || matchingTokens.length === legalTokens.length) {
            legalMatched = true;
          }
          signals.push("SIGNAL_LEGAL_NAME_MATCH(+10)");
        }

        // Brand Name Match in website content (+10)
        if (brandName) {
          const cleanBrand = normalizeCompanyName(brandName);
          const brandTokens = cleanBrand.split(/\s+/).filter((t) => t.length > 2);
          if (brandTokens.some((t) => titleText.includes(t) || bodyText.includes(t))) {
            score += 10;
            brandMatched = true;
            signals.push("SIGNAL_BRAND_NAME_MATCH(+10)");
          }
        }

        // CIN Match (+15)
        if (cin && bodyText.includes(cin.toLowerCase())) {
          score += 15;
          cinMatched = true;
          signals.push("SIGNAL_CIN_MATCH(+15)");
        }

        // Investor / Corporate Page Confirms Issuer Context (+5)
        if (bodyText.includes("investor") || bodyText.includes("contact") || bodyText.includes("about us") || bodyText.includes("corporate")) {
          score += 5;
          signals.push("SIGNAL_INVESTOR_CONTACT_CONFIRMATION(+5)");
        }
      }
    } catch (err: any) {
      logger.debug({ domain, err: err.message }, "CompanyDomainVerifier: HTTP GET inspection skipped");
    }

    // Strict Rule: Non-regulatory discovery sources (search engine, guessed) CANNOT verify canonical domain
    const hasIdentityLinkage = legalMatched || brandMatched || emailMatched || cinMatched;
    const finalScore = isRegulatorySource && hasIdentityLinkage 
      ? Math.min(score, 100) 
      : Math.min(score, 65);

    // Verification requires BOTH official regulatory provenance AND verified identity linkage
    const verified = isRegulatorySource && hasIdentityLinkage && finalScore >= 80;
    const status: "verified" | "needs_review" | "unverified" =
      verified ? "verified" : finalScore >= 50 ? "needs_review" : "unverified";

    return {
      verified,
      status,
      confidence: finalScore,
      source,
      sourceUrl: sourceUrl ?? null,
      domain,
      officialWebsite,
      verificationMethod: signals.join("; "),
      failureReason: !isRegulatorySource
        ? "AUTOMATED_OR_UNVERIFIED_SOURCE_CANNOT_PROVE_CANONICAL_IDENTITY"
        : !hasIdentityLinkage
        ? "MISSING_COMPANY_IDENTITY_LINKAGE"
        : undefined,
    };
  }
}
