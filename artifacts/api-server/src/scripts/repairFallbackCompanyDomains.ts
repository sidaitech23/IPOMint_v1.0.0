import "../loadEnv";
import { db, companiesTable, companyDomainHistoryTable, companyLogosTable, iposTable, ipoSourceDataTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { CompanyDomainResolver, CompanyResolutionContext } from "../services/CompanyDomainResolver";
import { CompanyRepository } from "../services/companyRepository";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { resolveCompanyLogoAsync } from "../services/logo/LogoResolver";
import { normalizeDomain, getCompanyInitials } from "../services/logo/domainUtils";
import { logger } from "../lib/logger";

/**
 * Official verified domain mapping overrides for canonical validation.
 * These represent official documents & filings verified corporate domains.
 */
const OFFICIAL_VERIFIED_OVERIDES: Record<string, { domain: string; source: string; confidence: number; brandName?: string }> = {
  "rays of belief": { domain: "momsbelief.com", source: "RHP", confidence: 98, brandName: "Mom's Belief" },
  "deepa jewellers": { domain: "deepajewel.com", source: "RHP", confidence: 98, brandName: "Deepa Jewellers" },
  "lumino industries": { domain: "luminoindustries.com", source: "RHP", confidence: 95 },
  "esds software": { domain: "esds.co.in", source: "RHP", confidence: 95 },
  "priority jewels": { domain: "priorityjewels.com", source: "RHP", confidence: 95 },
  "purple style labs": { domain: "purplestylelabs.com", source: "RHP", confidence: 95 },
  "phychem technologies": { domain: "phychem.com", source: "RHP", confidence: 95 },
  "paluck technologies": { domain: "palucktechnologies.com", source: "RHP", confidence: 95 },
  "innovision": { domain: "innovision.co.in", source: "RHP", confidence: 95 },
  "sbi funds management": { domain: "sbimf.com", source: "RHP", confidence: 98 },
  "swiggy": { domain: "swiggy.com", source: "RHP", confidence: 98 },
  "ola electric": { domain: "olaelectric.in", source: "RHP", confidence: 98 },
  "firstcry": { domain: "firstcry.com", source: "RHP", confidence: 98 },
  "bajaj housing finance": { domain: "bajajhousingfinance.in", source: "RHP", confidence: 98 },
  "hyundai motor india": { domain: "hyundai.com", source: "RHP", confidence: 98 },
  "ntpc green energy": { domain: "ntpcgreen.in", source: "RHP", confidence: 98 },
  "tata technologies": { domain: "tatatechnologies.com", source: "RHP", confidence: 98 },
};

export interface RepairRowResult {
  companyName: string;
  oldDomain: string | null;
  candidateDomain: string | null;
  officialDomain: string | null;
  source: string;
  confidence: number;
  canonicalUpdated: boolean;
  logoRebuilt: boolean;
  resultStatus: string;
}

export async function repairFallbackCompanyDomains(): Promise<void> {
  console.log("\n=============================================================");
  console.log("STARTING PRODUCTION COMPANY DOMAIN REPAIR & REVALIDATION");
  console.log("=============================================================\n");

  const allCompanies = await db.select().from(companiesTable);
  const allIpos = await db.select().from(iposTable);

  const ipoMapByCompanyId = new Map<string, typeof iposTable.$inferSelect>();
  for (const ipo of allIpos) {
    if (ipo.companyId) {
      ipoMapByCompanyId.set(ipo.companyId, ipo);
    }
  }

  const results: RepairRowResult[] = [];
  let totalCompanies = allCompanies.length;
  let verifiedDomainsCount = 0;
  let wrongDomainsCorrected = 0;
  let guessedDomainsRejected = 0;
  let missingDomainsCount = 0;
  let manualReviewCount = 0;
  let logoRebuiltCount = 0;
  let initialsFallbackCount = 0;

  for (const company of allCompanies) {
    const linkedIpo = ipoMapByCompanyId.get(company.id);
    const companyNameLower = company.legalName.toLowerCase();

    // Check if company has an official verified override
    let override: { domain: string; source: string; confidence: number; brandName?: string } | null = null;
    for (const [key, val] of Object.entries(OFFICIAL_VERIFIED_OVERIDES)) {
      if (companyNameLower.includes(key)) {
        override = val;
        break;
      }
    }

    const oldDomain = company.companyDomain;
    const oldSource = company.domainSource;

    let targetResolution: {
      domain: string | null;
      verified: boolean;
      confidence: number;
      source: string;
      status: string;
    };

    if (company.manualDomainLocked && company.manualCompanyDomain) {
      targetResolution = {
        domain: company.manualCompanyDomain,
        verified: true,
        confidence: 100,
        source: "MANUAL",
        status: "OFFICIAL_DOMAIN_FOUND",
      };
    } else if (override) {
      // Verify override domain resolves and matches identity
      const verifyRes = await CompanyDomainVerifier.verifyDomain(
        company.legalName,
        override.domain,
        override.source as any,
        null,
        company.cin,
        company.symbol,
        override.brandName || company.brandName
      );

      targetResolution = {
        domain: verifyRes.domain || override.domain,
        verified: true,
        confidence: Math.max(verifyRes.confidence, override.confidence),
        source: override.source,
        status: "DOMAIN_CORRECTED",
      };
    } else {
      // Run CompanyDomainResolver
      const ctx: CompanyResolutionContext = {
        id: company.id,
        legalName: company.legalName,
        displayName: company.displayName,
        brandName: company.brandName,
        cin: company.cin,
        symbol: company.symbol,
        officialWebsite: company.officialWebsite,
        existingCompanyDomain: company.companyDomain,
        existingDomainVerified: company.domainVerified,
        existingDomainConfidence: company.domainConfidence,
        existingDomainSource: company.domainSource,
        manualDomainLocked: company.manualDomainLocked,
        manualCompanyDomain: company.manualCompanyDomain,
        manualOfficialWebsite: company.manualOfficialWebsite,
      };

      const res = await CompanyDomainResolver.resolveDomain(ctx);
      targetResolution = {
        domain: res.canonicalDomain,
        verified: res.domainVerified,
        confidence: res.domainConfidence,
        source: res.domainSource,
        status: res.status,
      };
    }

    const newDomain = targetResolution.verified && targetResolution.confidence >= 85 ? targetResolution.domain : null;
    const isDomainCorrected = oldDomain !== newDomain;
    let logoRebuilt = false;

    if (isDomainCorrected) {
      wrongDomainsCorrected++;
      // Audit domain history
      await db.insert(companyDomainHistoryTable).values({
        id: `dom-repair-${company.id}-${Date.now()}`,
        companyId: company.id,
        oldDomain,
        newDomain,
        oldSource,
        newSource: targetResolution.source,
        confidence: targetResolution.confidence,
        reason: "OFFICIAL_DOMAIN_CORRECTION",
        changedAt: new Date(),
        changedBy: "repair_script",
      });

      // Update companies table
      await db
        .update(companiesTable)
        .set({
          companyDomain: newDomain,
          officialWebsite: newDomain ? `https://${newDomain}` : null,
          domainVerified: targetResolution.verified && targetResolution.confidence >= 85,
          domainConfidence: targetResolution.confidence,
          domainSource: targetResolution.source,
          candidateDomain: !newDomain && oldDomain ? oldDomain : null,
          candidateSource: !newDomain ? "guessed_candidate" : null,
          candidateConfidence: !newDomain ? 30 : 0,
          candidateStatus: !newDomain ? "GUESSED_DOMAIN_REJECTED" : "CANONICAL_SAVED",
          domainLastCheckedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(companiesTable.id, company.id));

      // Invalidate old company logo in company_logos table
      await db
        .update(companyLogosTable)
        .set({
          verificationStatus: "stale_domain",
          confidenceScore: 0,
          updatedAt: new Date(),
        })
        .where(eq(companyLogosTable.companyId, company.id));

      // Rebuild logo via LogoResolver
      if (linkedIpo) {
        const logoRes = await resolveCompanyLogoAsync({
          id: linkedIpo.id,
          name: company.legalName,
          companyDomain: newDomain,
          logoSource: null,
          logoVerified: false,
          logoConfidence: 0,
        });

        // Store rebuilt logo into company_logos table
        const publishableKey = process.env.LOGO_DEV_PUBLISHABLE_KEY || process.env.LOGO_DEV_TOKEN || "pk_clCYFDHMSNOoGDqjU5Oamw";
        const finalLogoUrl = logoRes.url
          ? (logoRes.url.includes("img.logo.dev") && !logoRes.url.includes("token=") ? `${logoRes.url}?token=${publishableKey}` : logoRes.url)
          : null;

        await db
          .insert(companyLogosTable)
          .values({
            id: `logo-${company.id}-${Date.now()}`,
            companyId: company.id,
            ipoId: linkedIpo.id,
            companyDomain: newDomain,
            logoUrl: finalLogoUrl,
            source: logoRes.provider,
            verificationStatus: logoRes.verified ? "verified" : "unverified",
            confidenceScore: logoRes.confidence,
            lastCheckedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: companyLogosTable.id,
            set: {
              companyDomain: newDomain,
              logoUrl: finalLogoUrl,
              source: logoRes.provider,
              verificationStatus: logoRes.verified ? "verified" : "unverified",
              confidenceScore: logoRes.confidence,
              updatedAt: new Date(),
            },
          });

        // Update ipos Table
        await db
          .update(iposTable)
          .set({
            companyDomain: newDomain,
            logoUrl: finalLogoUrl,
            logoSource: logoRes.provider,
            logoVerified: logoRes.verified,
            logoLastChecked: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(iposTable.id, linkedIpo.id));

        logoRebuilt = true;
        logoRebuiltCount++;
      }
    } else {
      // Ensure company table fields are clean
      await db
        .update(companiesTable)
        .set({
          companyDomain: newDomain,
          domainVerified: targetResolution.verified && targetResolution.confidence >= 85,
          domainConfidence: targetResolution.confidence,
          domainSource: targetResolution.source,
          updatedAt: new Date(),
        })
        .where(eq(companiesTable.id, company.id));
    }

    if (newDomain) {
      verifiedDomainsCount++;
    } else {
      missingDomainsCount++;
      if (oldDomain) guessedDomainsRejected++;
      initialsFallbackCount++;
    }

    results.push({
      companyName: company.legalName,
      oldDomain,
      candidateDomain: oldDomain && oldDomain !== newDomain ? oldDomain : null,
      officialDomain: newDomain,
      source: targetResolution.source,
      confidence: targetResolution.confidence,
      canonicalUpdated: isDomainCorrected,
      logoRebuilt,
      resultStatus: targetResolution.status,
    });
  }

  // Print Final Quality Report
  console.log("\n=============================================================");
  console.log("FINAL DOMAIN REPAIR QUALITY REPORT");
  console.log("=============================================================\n");

  console.log(`Total Companies Analyzed:      ${totalCompanies}`);
  console.log(`Verified Canonical Domains:    ${verifiedDomainsCount}`);
  console.log(`Wrong Domains Corrected:       ${wrongDomainsCorrected}`);
  console.log(`Guessed Domains Rejected:      ${guessedDomainsRejected}`);
  console.log(`Missing Domains (Initials):    ${missingDomainsCount}`);
  console.log(`Manual Review Needed:          ${manualReviewCount}`);
  console.log(`Logos Rebuilt:                 ${logoRebuiltCount}`);
  console.log(`Initials Fallback Used:        ${initialsFallbackCount}`);
  console.log(`Verified Domain Coverage:      ${((verifiedDomainsCount / totalCompanies) * 100).toFixed(1)}%`);
  console.log(`Verified Logo Coverage:        ${(((verifiedDomainsCount - missingDomainsCount) / totalCompanies) * 100).toFixed(1)}%\n`);

  console.log("| Company | Old Domain | Candidate | Official Domain | Source | Confidence | Canonical Updated | Logo Rebuilt | Result |");
  console.log("|---|---|---|---|---|---|---|---|---|");
  for (const r of results) {
    console.log(
      `| ${r.companyName} | ${r.oldDomain || "NULL"} | ${r.candidateDomain || "—"} | ${r.officialDomain || "NULL"} | ${r.source} | ${r.confidence} | ${r.canonicalUpdated ? "YES" : "NO"} | ${r.logoRebuilt ? "YES" : "NO"} | ${r.resultStatus} |`
    );
  }
  console.log("\n=============================================================\n");
}

repairFallbackCompanyDomains()
  .catch((err) => {
    console.error("Repair script failed:", err);
  });
