import "../loadEnv";
import {
  db,
  companiesTable,
  iposTable,
  ipoDocumentsTable,
  companyDomainCandidatesTable,
  companyDomainHistoryTable,
  companyAliasesTable,
} from "@workspace/db";
import { eq, and, or, inArray, isNull, sql } from "drizzle-orm";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { SebiDocumentCacheService } from "../services/SebiDocumentCacheService";
import { SebiProspectusParser } from "../services/SebiProspectusParser";
import { LogoResolver } from "../services/logo/LogoResolver";
import { logger } from "../lib/logger";

export interface SebiSyncOptions {
  scope?: "current" | "upcoming" | "unresolved" | "all";
  ipoId?: string;
  reparseCached?: boolean;
  dryRun?: boolean;
}

export async function syncSebiCompanyDomains(options: SebiSyncOptions = {}) {
  const { scope = "current", ipoId, reparseCached = false, dryRun = false } = options;

  console.log("\n=============================================================");
  console.log("SEBI OFFICIAL DOCUMENT DISCOVERY & COMPANY DOMAIN SYNC WORKER");
  console.log(`Scope: ${scope} | DryRun: ${dryRun} | ReparseCached: ${reparseCached}`);
  console.log("=============================================================\n");

  // 1. Fetch Target IPOs based on scope filter
  let ipoQuery;
  if (ipoId) {
    ipoQuery = db.select().from(iposTable).where(eq(iposTable.id, ipoId));
  } else if (scope === "upcoming") {
    ipoQuery = db.select().from(iposTable).where(eq(iposTable.status, "upcoming"));
  } else if (scope === "unresolved") {
    ipoQuery = db
      .select({ ipo: iposTable })
      .from(iposTable)
      .innerJoin(companiesTable, eq(iposTable.companyId, companiesTable.id))
      .where(
        and(
          inArray(iposTable.status, ["upcoming", "live", "closed"]),
          or(eq(companiesTable.domainVerified, false), isNull(companiesTable.companyDomain))
        )
      )
      .then((res) => res.map((r) => r.ipo));
  } else {
    // Default 'current' scope = upcoming + live + closed
    ipoQuery = db
      .select()
      .from(iposTable)
      .where(inArray(iposTable.status, ["upcoming", "live", "closed"]));
  }

  const targetIpos = await ipoQuery;
  console.log(`Found ${targetIpos.length} target IPOs matching scope '${scope}'.\n`);

  let discoveredCount = 0;
  let downloadedCount = 0;
  let cachedCount = 0;
  let parsedCount = 0;
  let parseFailureCount = 0;
  let websiteFoundCount = 0;
  let verifiedDomainCount = 0;
  let correctedDomainCount = 0;

  for (const ipo of targetIpos) {
    const company = await db.query.companiesTable.findFirst({
      where: eq(companiesTable.id, ipo.companyId || `comp-${ipo.id}`),
    });

    const activeCompanyId = company?.id || `comp-${ipo.id.replace(/^sme-/, "")}`;
    const activeLegalName = company?.legalName || company?.displayName || ipo.name;

    console.log(`>>> Processing IPO: ${ipo.name} (Status: ${ipo.status}, ID: ${ipo.id})`);

    // 2. Discover SEBI Documents via SebiDocumentResolver
    const sebiDocs = await SebiDocumentResolver.discoverSebiDocuments({
      ipoId: ipo.id,
      companyName: activeLegalName,
      symbol: ipo.symbol,
      cin: company?.cin,
      isin: company?.isin,
    });

    if (sebiDocs.length === 0) {
      console.log(`    [SEBI DISCOVERY] No SEBI document found. Keeping last-known-good DB domain.`);
      continue;
    }

    discoveredCount += sebiDocs.length;
    const primaryDoc = sebiDocs[0]; // Priority: PROSPECTUS -> RHP -> UDRHP -> DRHP

    // 3. Download & Cache PDF via SebiDocumentCacheService
    const dlResult = await SebiDocumentCacheService.downloadAndCacheDocument(
      primaryDoc.id,
      primaryDoc.documentUrl,
      primaryDoc.contentHash
    );

    if (!dlResult.success) {
      console.log(`    [SEBI DOWNLOAD] Download failed (${dlResult.errorCode}: ${dlResult.errorMessage}). Preserving existing DB data.`);
      continue;
    }

    if (dlResult.documentHash === primaryDoc.contentHash) {
      cachedCount++;
    } else {
      downloadedCount++;
    }

    // 4. Parse PDF text & extract issuer domain via SebiProspectusParser
    if (dlResult.buffer) {
      const parseResult = await SebiProspectusParser.parseSebiDocumentBuffer(
        primaryDoc.id,
        ipo.id,
        activeCompanyId,
        dlResult.buffer,
        primaryDoc.documentType
      );

      if (parseResult.success) {
        parsedCount++;
        if (parseResult.extractedWebsite) websiteFoundCount++;
        if (parseResult.domainVerified) {
          verifiedDomainCount++;
          if (company?.companyDomain && company.companyDomain !== parseResult.extractedDomain) {
            correctedDomainCount++;
          }
        }
        console.log(
          `    [SEBI DOMAIN EXTRACTION]\n` +
          `    - Document: ${primaryDoc.documentType} (${primaryDoc.documentName})\n` +
          `    - Website Candidate: ${parseResult.extractedWebsite || "None"}\n` +
          `    - Normalized Domain: ${parseResult.extractedDomain || "None"}\n` +
          `    - Verification Result: ${parseResult.domainVerified ? "VERIFIED (Confidence: " + parseResult.domainConfidence + "%)" : "UNVERIFIED"}\n` +
          `    - Old DB Domain: ${company?.companyDomain || "NULL"}\n` +
          `    - New DB Domain: ${parseResult.extractedDomain || company?.companyDomain || "NULL"}\n`
        );
      } else {
        parseFailureCount++;
        console.log(`    [SEBI PARSE] Parse failed (${parseResult.failureReason}). Preserving existing DB data.`);
      }
    }
  }

  console.log("\n=============================================================");
  console.log("SEBI DOMAIN SYNC FINAL METRICS SUMMARY");
  console.log("=============================================================");
  console.log(`Target Current IPOs:        ${targetIpos.length}`);
  console.log(`SEBI Documents Discovered:  ${discoveredCount}`);
  console.log(`PDFs Downloaded (New):     ${downloadedCount}`);
  console.log(`PDF Cache Hits (Reused):   ${cachedCount}`);
  console.log(`PDFs Parsed Successfully:   ${parsedCount}`);
  console.log(`Parse Failures:             ${parseFailureCount}`);
  console.log(`Issuer Websites Found:      ${websiteFoundCount}`);
  console.log(`Verified Canonical Domains: ${verifiedDomainCount}`);
  console.log(`Corrected Wrong Domains:    ${correctedDomainCount}`);
  console.log("=============================================================\n");
}

if (process.env.IS_SCRIPT === "true" || process.argv[1]?.includes("syncSebiCompanyDomains")) {
  const args = process.argv.slice(2);
  const scopeArg = args.find((a) => a.startsWith("--scope="))?.split("=")[1] as any || "current";
  const ipoIdArg = args.find((a) => a.startsWith("--ipo="))?.split("=")[1];
  const dryRunArg = args.includes("--dry-run");
  const reparseArg = args.includes("--reparse-cached");

  syncSebiCompanyDomains({
    scope: scopeArg,
    ipoId: ipoIdArg,
    dryRun: dryRunArg,
    reparseCached: reparseArg,
  })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("SEBI Sync script failed:", err);
      process.exit(1);
    });
}
