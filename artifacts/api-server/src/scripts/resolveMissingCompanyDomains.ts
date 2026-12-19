import "../loadEnv";
import { db, iposTable, companiesTable, companyLogosTable } from "@workspace/db";
import { eq, or, isNull, lt } from "drizzle-orm";
import { OfficialCompanyWebsiteResolver } from "../services/OfficialCompanyWebsiteResolver";
import { LogoResolver } from "../services/logo/LogoResolver";
import { logger } from "../lib/logger";

interface SummaryRow {
  ipo: string;
  legalCompany: string;
  oldDomain: string;
  newDomain: string;
  source: string;
  confidence: string;
  verified: string;
  logoStatus: string;
  action: string;
}

export async function resolveMissingCompanyDomains() {
  console.log("=============================================================");
  console.log("STARTING OFFICIAL COMPANY DOMAIN BACKFILL & LOGO RESOLUTION");
  console.log("=============================================================\n");

  const allIpos = await db.query.iposTable.findMany();
  const allCompanies = await db.query.companiesTable.findMany();

  let totalCompanies = allCompanies.length;
  let verifiedDomainsCount = 0;
  let missingDomainsCount = 0;
  let initialsFallbackCount = 0;
  let parseFailureCount = 0;
  let identityConflictCount = 0;

  const summaryRows: SummaryRow[] = [];
  let logoDevSuccessCount = 0;
  let correctedCount = 0;
  let manualReviewCount = 0;
  let noDomainCount = 0;

  for (const comp of allCompanies) {
    const compName = comp.displayName || comp.legalName;
    const oldDomainVal = comp.companyDomain;

    const matchingIpo = allIpos.find(
      (i) => i.companyId === comp.id || (i.companyName && compName && i.companyName.toLowerCase() === compName.toLowerCase())
    );

    console.log(`\n-------------------------------------------------------------`);
    console.log(`Company: ${compName}`);
    console.log(`IPO: ${matchingIpo?.companyName || "N/A"} (${matchingIpo?.id || "N/A"})`);
    console.log(`Old Domain: ${oldDomainVal || "NULL"}`);
    console.log(`RHP available: ${matchingIpo?.rhpUrl ? "YES" : "NO"}`);
    console.log(`DRHP available: ${matchingIpo?.drhpUrl ? "YES" : "NO"}`);

    const res = await OfficialCompanyWebsiteResolver.resolveCompanyWebsite({
      companyId: comp.id,
      legalName: comp.legalName,
      brandName: comp.brandName,
      cin: comp.cin,
      isin: matchingIpo?.isin,
      symbol: matchingIpo?.symbol,
      exchange: matchingIpo?.exchange,
      rhpUrl: matchingIpo?.rhpUrl,
      drhpUrl: matchingIpo?.drhpUrl,
      ipoId: matchingIpo?.id,
    });

    console.log(`Candidate Domain: ${res.candidateDomain || "None"}`);
    console.log(`Source: ${res.source}`);
    console.log(`Selected Canonical Domain: ${res.domain || "NULL"}`);
    console.log(`Confidence: ${res.confidence}%`);
    console.log(`Verified: ${res.verified ? "YES" : "NO"}`);
    console.log(`Status: ${res.status}`);

    let logoSource = "initials";
    let logoInvoked = "NO";

    // Re-fetch company after potential update
    const updatedComp = await db.query.companiesTable.findFirst({
      where: eq(companiesTable.id, comp.id),
    });

    if (matchingIpo) {
      logoInvoked = "YES";
      const logoRes = await LogoResolver.resolveAndSaveLogo({
        id: matchingIpo.id,
        name: compName,
        companyDomain: updatedComp?.domainVerified && (updatedComp.domainConfidence || 0) >= 85 ? updatedComp.companyDomain : null,
        officialWebsite: updatedComp?.officialWebsite || undefined,
      });

      logoSource = logoRes.provider;

      // Update IPO record with verified domain & logo source
      await db
        .update(iposTable)
        .set({
          companyDomain: updatedComp?.domainVerified && (updatedComp.domainConfidence || 0) >= 85 ? updatedComp.companyDomain : null,
          logoUrl: logoRes.url,
          logoSource: logoRes.provider,
          logoVerified: logoRes.verified,
          logoLastChecked: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(iposTable.id, matchingIpo.id));
    }

    console.log(`Database updated: ${res.verified ? "YES" : "NO"}`);
    console.log(`Logo resolver invoked: ${logoInvoked}`);
    console.log(`Final logo source: ${logoSource}`);

    let actionStatus = "UNVERIFIED";
    if (res.verified && res.domain) {
      verifiedDomainsCount++;
      if (oldDomainVal !== res.domain) {
        actionStatus = "CORRECTED";
        correctedCount++;
      } else {
        actionStatus = "VERIFIED";
      }
    } else {
      missingDomainsCount++;
      if (res.status === 'NO_WEBSITE_IN_DOCUMENT' || res.status === 'NO_DOCUMENT') {
        parseFailureCount++;
        actionStatus = "NO_OFFICIAL_DOMAIN";
        noDomainCount++;
      } else if (res.status === 'IDENTITY_MISMATCH' || res.status === 'AMBIGUOUS') {
        identityConflictCount++;
        actionStatus = "MANUAL_REVIEW";
        manualReviewCount++;
      }
    }

    if (logoSource === 'logo_dev') {
      logoDevSuccessCount++;
    } else if (logoSource === 'initials') {
      initialsFallbackCount++;
    }

    summaryRows.push({
      ipo: matchingIpo?.companyName || matchingIpo?.id || "N/A",
      legalCompany: compName,
      oldDomain: oldDomainVal || "NULL",
      newDomain: res.domain || "NULL",
      source: res.source,
      confidence: `${res.confidence}%`,
      verified: res.verified ? "YES" : "NO",
      logoStatus: logoSource,
      action: actionStatus,
    });
  }

  const coveragePct = Math.round(((totalCompanies - noDomainCount) / (totalCompanies || 1)) * 100);
  const verifiedDomainPct = Math.round((verifiedDomainsCount / (totalCompanies || 1)) * 100);
  const logoDevPct = Math.round((logoDevSuccessCount / (totalCompanies || 1)) * 100);
  const initialsFallbackPct = Math.round((initialsFallbackCount / (totalCompanies || 1)) * 100);

  console.log("\n=============================================================");
  console.log("IPO COMPANY DOMAIN QUALITY REPORT");
  console.log("=============================================================\n");

  console.log(`Total companies:            ${totalCompanies}`);
  console.log(`Verified:                   ${verifiedDomainsCount}`);
  console.log(`Corrected:                  ${correctedCount}`);
  console.log(`Unverified:                 ${missingDomainsCount}`);
  console.log(`No domain:                  ${noDomainCount}`);
  console.log(`Conflicts:                  ${identityConflictCount}`);
  console.log(`Manual review required:     ${manualReviewCount}`);
  console.log("");
  console.log(`Coverage %:                 ${coveragePct}%`);
  console.log(`Verified official domain %: ${verifiedDomainPct}%`);
  console.log(`Logo.dev success %:         ${logoDevPct}%`);
  console.log(`Initials fallback %:        ${initialsFallbackPct}%`);
  console.log("\n-------------------------------------------------------------\n");

  console.table(summaryRows.slice(0, 50)); // Display detailed table for audited companies
  console.log("=============================================================\n");
}

if (process.argv[1]?.includes("resolveMissingCompanyDomains")) {
  resolveMissingCompanyDomains()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Backfill failed:", err);
      process.exit(1);
    });
}
