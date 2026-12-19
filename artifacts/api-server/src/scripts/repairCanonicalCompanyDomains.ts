import "../loadEnv";
import {
  db,
  companiesTable,
  iposTable,
  companyDomainCandidatesTable,
  companyDomainHistoryTable,
  companyLogosTable,
  ipoDocumentsTable,
} from "@workspace/db";
import { eq, and, or, inArray, sql } from "drizzle-orm";
import { CompanyRepository } from "../services/companyRepository";
import { OfficialCompanyWebsiteResolver } from "../services/OfficialCompanyWebsiteResolver";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { normalizeDomain, validateDomain, isPublicOrAggregatorDomain } from "../services/logo/domainUtils";
import { LogoResolver } from "../services/logo/LogoResolver";
import { logger } from "../lib/logger";

interface CliOptions {
  dryRun: boolean;
  limit: number;
  scope: "current" | "all";
  companyId?: string;
  resume: boolean;
}

function parseCliArgs(): CliOptions {
  const args = process.argv.slice(2);
  const options: CliOptions = {
    dryRun: false,
    limit: 10,
    scope: "current",
    resume: false,
  };

  for (const arg of args) {
    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg.startsWith("--limit=")) {
      const val = parseInt(arg.split("=")[1], 10);
      if (!isNaN(val) && val > 0) options.limit = val;
    } else if (arg === "--scope=all") {
      options.scope = "all";
    } else if (arg === "--scope=current") {
      options.scope = "current";
    } else if (arg.startsWith("--company-id=")) {
      options.companyId = arg.split("=")[1];
    } else if (arg === "--resume") {
      options.resume = true;
    }
  }

  return options;
}

export interface RepairRowReport {
  companyId: string;
  ipoId: string;
  legalName: string;
  oldDomain: string | null;
  candidateDomain: string | null;
  evidenceSource: string;
  verificationResult: boolean;
  confidence: number;
  databaseAction: "UPDATED" | "PRESERVED" | "NOOP" | "DRY_RUN_WOULD_UPDATE" | "DRY_RUN_WOULD_PRESERVE";
  logoInvalidationResult: string;
  failureReason: string;
}

export async function runCanonicalDomainRepair(options: CliOptions) {
  console.log("\n================================================================================");
  console.log("SAFE CANONICAL COMPANY DOMAIN REPAIR & AUDIT");
  console.log(`DryRun:     ${options.dryRun}`);
  console.log(`Limit:      ${options.limit}`);
  console.log(`Scope:      ${options.scope}`);
  console.log(`CompanyId:  ${options.companyId || "all in scope"}`);
  console.log(`Resume:     ${options.resume}`);
  console.log("================================================================================\n");

  // 1. Fetch targeted companies and IPOs
  let query = db
    .select({
      ipoId: iposTable.id,
      ipoName: iposTable.name,
      ipoStatus: iposTable.status,
      ipoSymbol: iposTable.symbol,
      ipoCompanyId: iposTable.companyId,
      companyId: companiesTable.id,
      legalName: companiesTable.legalName,
      displayName: companiesTable.displayName,
      brandName: companiesTable.brandName,
      cin: companiesTable.cin,
      symbol: companiesTable.symbol,
      officialWebsite: companiesTable.officialWebsite,
      companyDomain: companiesTable.companyDomain,
      domainVerified: companiesTable.domainVerified,
      domainConfidence: companiesTable.domainConfidence,
      domainSource: companiesTable.domainSource,
      manualDomainLocked: companiesTable.manualDomainLocked,
    })
    .from(iposTable)
    .leftJoin(companiesTable, eq(iposTable.companyId, companiesTable.id));

  const allRows = await query;

  // Filter based on scope
  let candidateRows = allRows;
  if (options.companyId) {
    candidateRows = candidateRows.filter(
      (r) => r.companyId === options.companyId || r.ipoCompanyId === options.companyId || r.ipoId === options.companyId
    );
  } else if (options.scope === "current") {
    candidateRows = candidateRows.filter(
      (r) => r.ipoStatus === "upcoming" || r.ipoStatus === "active" || r.ipoStatus === "ongoing"
    );
  }

  // Filter out already verified if --resume
  if (options.resume) {
    candidateRows = candidateRows.filter((r) => !(r.domainVerified && (r.domainConfidence ?? 0) >= 80));
  }

  // Apply limit
  candidateRows = candidateRows.slice(0, options.limit);

  console.log(`Selected ${candidateRows.length} targets for processing.\n`);

  const reports: RepairRowReport[] = [];

  for (let i = 0; i < candidateRows.length; i++) {
    const row = candidateRows[i];
    const targetCompanyId = row.companyId || `comp-${row.ipoId.replace(/^sme-/, "")}`;
    const legalName = row.legalName || row.ipoName;
    const oldDomain = row.companyDomain || null;

    console.log(`[${i + 1}/${candidateRows.length}] Processing: ${legalName} (IPO: ${row.ipoId}, Comp: ${targetCompanyId})`);

    // If manual locked, respect lock
    if (row.manualDomainLocked && oldDomain) {
      reports.push({
        companyId: targetCompanyId,
        ipoId: row.ipoId,
        legalName,
        oldDomain,
        candidateDomain: oldDomain,
        evidenceSource: "MANUAL_LOCK",
        verificationResult: true,
        confidence: 100,
        databaseAction: "PRESERVED",
        logoInvalidationResult: "PRESERVED_MANUAL_LOCK",
        failureReason: "None (Manual Domain Lock active)",
      });
      continue;
    }

    // Resolve domain using OfficialCompanyWebsiteResolver (strict regulatory + document extraction)
    let candidateDomain: string | null = null;
    let evidenceSource = "NONE";
    let verificationResult = false;
    let confidence = 0;
    let failureReason = "NO_OFFICIAL_DOCUMENT_FOUND";
    let dbAction: RepairRowReport["databaseAction"] = "NOOP";
    let logoResult = "NOT_AFFECTED";

    try {
      const resolution = await OfficialCompanyWebsiteResolver.resolveCompanyWebsite({
        companyId: targetCompanyId,
        ipoId: row.ipoId,
        legalName,
        brandName: row.brandName,
        cin: row.cin,
        symbol: row.symbol || row.ipoSymbol,
        dryRun: options.dryRun,
      });

      candidateDomain = resolution.domain;
      evidenceSource = resolution.source;
      verificationResult = resolution.verified;
      confidence = resolution.confidence;

      if (resolution.verified && resolution.domain) {
        failureReason = "None (Successfully verified via regulatory evidence)";
        if (options.dryRun) {
          dbAction = oldDomain !== resolution.domain ? "DRY_RUN_WOULD_UPDATE" : "DRY_RUN_WOULD_PRESERVE";
          logoResult = oldDomain !== resolution.domain ? "WOULD_INVALIDATE_OLD_LOGOS" : "UNCHANGED";
        } else {
          // Perform real atomic update
          await CompanyRepository.saveCompanyDomain(
            targetCompanyId,
            resolution.domain,
            resolution.officialWebsite,
            resolution.source,
            resolution.confidence,
            true,
            `Phase 2 Canonical Repair from ${resolution.source}`
          );
          dbAction = "UPDATED";
          logoResult = oldDomain !== resolution.domain ? "INVALIDATED_STALE_LOGOS" : "PRESERVED";
        }
      } else {
        failureReason = resolution.failureReason || `Domain score ${resolution.confidence} below canonical threshold (80)`;
        if (!options.dryRun && resolution.candidateDomain && !isPublicOrAggregatorDomain(resolution.candidateDomain)) {
          // Store unverified candidate separately without modifying canonical domain
          await db
            .update(companiesTable)
            .set({
              candidateDomain: resolution.candidateDomain,
              candidateSource: resolution.source,
              candidateConfidence: resolution.confidence,
              candidateStatus: "MANUAL_REVIEW",
              updatedAt: new Date(),
            })
            .where(eq(companiesTable.id, targetCompanyId));
        }
        dbAction = options.dryRun ? "DRY_RUN_WOULD_PRESERVE" : "PRESERVED";
      }
    } catch (err: any) {
      failureReason = `Exception: ${err.message}`;
      dbAction = "NOOP";
    }

    reports.push({
      companyId: targetCompanyId,
      ipoId: row.ipoId,
      legalName,
      oldDomain,
      candidateDomain,
      evidenceSource,
      verificationResult,
      confidence,
      databaseAction: dbAction,
      logoInvalidationResult: logoResult,
      failureReason,
    });
  }

  // Print Summary Table
  console.log("\n================================================================================");
  console.log("CANONICAL REPAIR EXECUTION REPORT");
  console.log("================================================================================\n");

  console.table(
    reports.map((r) => ({
      Company: r.legalName.slice(0, 25),
      "Old Domain": r.oldDomain || "null",
      "Candidate Domain": r.candidateDomain || "null",
      Source: r.evidenceSource,
      Verified: r.verificationResult ? "YES" : "NO",
      Score: r.confidence,
      Action: r.databaseAction,
      "Failure Reason": r.failureReason.slice(0, 45),
    }))
  );

  const verifiedCount = reports.filter((r) => r.verificationResult).length;
  const unresolvedCount = reports.filter((r) => !r.verificationResult).length;
  console.log(`\nSummary: Total processed: ${reports.length} | Verified: ${verifiedCount} | Unresolved/Safely Preserved: ${unresolvedCount}\n`);

  return reports;
}

if (require.main === module) {
  const options = parseCliArgs();
  runCanonicalDomainRepair(options)
    .then(() => {
      console.log("Repair script finished cleanly.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Repair script failed:", err);
      process.exit(1);
    });
}
