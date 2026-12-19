import "../loadEnv";
import { db, companiesTable, iposTable, companyDomainCandidatesTable, companyDomainHistoryTable } from "@workspace/db";
import { eq, and, or, inArray } from "drizzle-orm";
import { OfficialCompanyWebsiteResolver } from "../services/OfficialCompanyWebsiteResolver";
import { OfficialIpoDocumentResolver } from "../services/OfficialIpoDocumentResolver";
import { LogoResolver } from "../services/logo/LogoResolver";
import { logger } from "../lib/logger";

export interface RepairOptions {
  scope?: 'current' | 'unresolved' | 'all';
  retryParseFailures?: boolean;
  companyId?: string;
  dryRun?: boolean;
}

export interface DetailedResultRow {
  ipo: string;
  document: string;
  parse: string;
  websiteCandidate: string;
  verifiedDomain: string;
  source: string;
  confidence: string;
  dbUpdated: string;
  logoResult: string;
  scopeType: 'CURRENT_IPO' | 'HISTORICAL_IPO' | 'CONTAMINATION';
  failureReason?: string;
}

export async function repairUnresolvedCompanyDomains(opts: RepairOptions = {}) {
  const scope = opts.scope || 'unresolved';
  const retryParseFailures = opts.retryParseFailures ?? true;
  const companyId = opts.companyId;
  const dryRun = opts.dryRun ?? false;

  console.log("\n=============================================================");
  console.log("STARTING PRODUCTION UNRESOLVED COMPANY DOMAIN REPAIR WORKER");
  console.log(`Scope: ${scope} | Retry Failures: ${retryParseFailures} | DryRun: ${dryRun}`);
  console.log("=============================================================\n");

  const allCompanies = await db.query.companiesTable.findMany();
  const allIpos = await db.query.iposTable.findMany();

  // Classify IPO scope: Current (Upcoming, Live, Closed/Recently Listed) vs Historical
  const currentIpoCompanyIds = new Set<string>();
  const allIpoCompanyIds = new Set<string>();

  for (const ipo of allIpos) {
    if (ipo.companyId) {
      allIpoCompanyIds.add(ipo.companyId);
      const statusLower = (ipo.status || "").toLowerCase();
      if (
        statusLower.includes("upcoming") ||
        statusLower.includes("live") ||
        statusLower.includes("active") ||
        statusLower.includes("closed") ||
        statusLower.includes("listed") ||
        !ipo.listingDate ||
        ipo.listingDate === "TBA"
      ) {
        currentIpoCompanyIds.add(ipo.companyId);
      }
    }
  }

  // Filter target companies based on CLI flags
  let targetCompanies = allCompanies;
  if (companyId) {
    targetCompanies = allCompanies.filter((c) => c.id === companyId);
  } else if (scope === 'unresolved') {
    targetCompanies = allCompanies.filter((c) => !c.domainVerified || (c.domainConfidence || 0) < 85);
  } else if (scope === 'current') {
    targetCompanies = allCompanies.filter((c) => currentIpoCompanyIds.has(c.id));
  }

  let totalEvaluated = 0;
  let currentIpoCount = 0;
  let verifiedCurrentIpoCount = 0;
  let currentIpoUnresolvedCount = 0;
  let historicalVerifiedCount = 0;
  let parseFailuresRemaining = 0;
  let identityConflictsRemaining = 0;
  let wrongDomainsCorrected = 0;
  let logoDevSuccessCount = 0;
  let officialSiteLogoCount = 0;
  let initialsCount = 0;

  const resultRows: DetailedResultRow[] = [];

  for (const comp of targetCompanies) {
    totalEvaluated++;
    const compName = comp.displayName || comp.legalName;
    const oldDomainVal = comp.companyDomain;
    const isCurrentIpo = currentIpoCompanyIds.has(comp.id);
    const scopeType = isCurrentIpo ? 'CURRENT_IPO' : allIpoCompanyIds.has(comp.id) ? 'HISTORICAL_IPO' : 'CONTAMINATION';

    if (isCurrentIpo) currentIpoCount++;

    const matchingIpo = allIpos.find(
      (i) => i.companyId === comp.id || (i.companyName && compName && i.companyName.toLowerCase() === compName.toLowerCase())
    );

    // 1. Resolve Official Documents for the IPO
    const docs = matchingIpo
      ? await OfficialIpoDocumentResolver.resolveOfficialIpoDocuments(matchingIpo.id, matchingIpo.rhpUrl, matchingIpo.drhpUrl)
      : [];

    const primaryDoc = docs[0];

    // 2. Resolve Official Company Website & Domain
    const res = await OfficialCompanyWebsiteResolver.resolveCompanyWebsite({
      companyId: comp.id,
      legalName: comp.legalName,
      brandName: comp.brandName,
      cin: comp.cin,
      isin: (matchingIpo as any)?.isin ?? null,
      symbol: matchingIpo?.symbol ?? null,
      exchange: matchingIpo?.exchange ?? null,
      rhpUrl: primaryDoc?.documentType === 'RHP' ? primaryDoc.documentUrl : (matchingIpo as any)?.rhpUrl ?? null,
      drhpUrl: primaryDoc?.documentType === 'DRHP' ? primaryDoc.documentUrl : (matchingIpo as any)?.drhpUrl ?? null,
      ipoId: matchingIpo?.id,
    });

    let dbUpdated = "NO";
    let logoResult = "initials";

    // 3. Rebuild Logo & Update DB if verified
    if (res.verified && res.domain && !dryRun) {
      dbUpdated = "YES";
      if (oldDomainVal !== res.domain) {
        wrongDomainsCorrected++;
      }

      if (isCurrentIpo) {
        verifiedCurrentIpoCount++;
      } else {
        historicalVerifiedCount++;
      }

      if (matchingIpo) {
        const logoRes = await LogoResolver.resolveAndSaveLogo({
          id: matchingIpo.id,
          name: compName,
          companyDomain: res.domain,
          officialWebsite: res.officialWebsite || undefined,
        });
        logoResult = logoRes.provider;
      }
    } else {
      if (isCurrentIpo) currentIpoUnresolvedCount++;
      if (res.status === 'NO_WEBSITE_IN_DOCUMENT' || res.status === 'NO_DOCUMENT') {
        parseFailuresRemaining++;
      } else if (res.status === 'IDENTITY_MISMATCH' || res.status === 'AMBIGUOUS') {
        identityConflictsRemaining++;
      }
    }

    if (logoResult === 'logo_dev') logoDevSuccessCount++;
    else if (logoResult === 'official_website') officialSiteLogoCount++;
    else initialsCount++;

    resultRows.push({
      ipo: matchingIpo?.name || matchingIpo?.id || "N/A",
      document: primaryDoc ? `${primaryDoc.documentType} (${primaryDoc.source})` : "NONE",
      parse: res.status,
      websiteCandidate: res.candidateDomain || "-",
      verifiedDomain: res.domain || "NULL",
      source: res.source,
      confidence: `${res.confidence}%`,
      dbUpdated,
      logoResult,
      scopeType,
      failureReason: res.failureReason,
    });
  }

  const currentVerifiedPct = Math.round((verifiedCurrentIpoCount / (currentIpoCount || 1)) * 100);
  const overallVerifiedPct = Math.round(((verifiedCurrentIpoCount + historicalVerifiedCount) / (totalEvaluated || 1)) * 100);

  console.log("\n=============================================================");
  console.log("FINAL PRODUCTION REPAIR METRICS & QUALITY REPORT");
  console.log("=============================================================\n");

  console.log(`TOTAL EVALUATED COMPANIES:         ${totalEvaluated}`);
  console.log(`Current IPO issuers:                ${currentIpoCount}`);
  console.log(`Verified current IPO domains:       ${verifiedCurrentIpoCount} (${currentVerifiedPct}%)`);
  console.log(`Current IPO unresolved:             ${currentIpoUnresolvedCount}`);
  console.log(`Historical verified domains:        ${historicalVerifiedCount}`);
  console.log(`Document parse failures remaining:  ${parseFailuresRemaining}`);
  console.log(`Identity conflicts remaining:       ${identityConflictsRemaining}`);
  console.log(`Wrong domains corrected:            ${wrongDomainsCorrected}`);
  console.log(`Logo.dev successes:                 ${logoDevSuccessCount}`);
  console.log(`Official-site logo successes:       ${officialSiteLogoCount}`);
  console.log(`Initials fallback count:            ${initialsCount}`);
  console.log("");
  console.log(`Current IPO verified domain %:       ${currentVerifiedPct}%`);
  console.log(`Overall verified domain %:           ${overallVerifiedPct}%`);
  console.log("\n-------------------------------------------------------------\n");

  console.table(
    resultRows.map((r) => ({
      IPO: r.ipo,
      Document: r.document,
      Parse: r.parse,
      Candidate: r.websiteCandidate,
      VerifiedDomain: r.verifiedDomain,
      Source: r.source,
      Confidence: r.confidence,
      DBUpdated: r.dbUpdated,
      LogoResult: r.logoResult,
    })).slice(0, 50)
  );

  console.log("=============================================================\n");
}

if (process.argv[1]?.includes("repairUnresolvedCompanyDomains")) {
  const args = process.argv.slice(2);
  const scopeArg = args.find((a) => a.startsWith("--scope="))?.split("=")[1] as any;
  const companyArg = args.find((a) => a.startsWith("--company="))?.split("=")[1];
  const dryRun = args.includes("--dry-run");

  repairUnresolvedCompanyDomains({
    scope: scopeArg || 'unresolved',
    retryParseFailures: true,
    companyId: companyArg,
    dryRun,
  })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Repair script failed:", err);
      process.exit(1);
    });
}
