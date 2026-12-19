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
import { eq, inArray, and, or, isNull, sql } from "drizzle-orm";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { SebiDocumentCacheService } from "../services/SebiDocumentCacheService";
import { SebiProspectusParser } from "../services/SebiProspectusParser";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { normalizeDomain, isPublicOrAggregatorDomain } from "../services/logo/domainUtils";
import { LogoResolver } from "../services/logo/LogoResolver";
import { logger } from "../lib/logger";
import crypto from "crypto";

export interface RepairAllOptions {
  scope?: "current" | "all";
  dryRun?: boolean;
}

export interface RepairResultRow {
  ipoId: string;
  ipoName: string;
  legalName: string;
  oldDomain: string | null;
  sebiWebsite: string | null;
  newDomain: string | null;
  verified: boolean;
  confidence: number;
  dbAction: string;
  logoAction: string;
}

export async function repairAllCanonicalCompanyDomains(options: RepairAllOptions = {}) {
  const { scope = "current", dryRun = false } = options;

  console.log("\n==================================================================================");
  console.log("ONE-TIME CANONICAL COMPANY DOMAIN REPAIR & LOGO REBUILD WORKER");
  console.log(`Scope: ${scope} | DryRun: ${dryRun}`);
  console.log("==================================================================================\n");

  // 1. BEFORE SQL AUDIT
  console.log("--- 1. BEFORE REPAIR SQL AUDIT ---");
  const allCompaniesBefore = await db.select().from(companiesTable);
  const totalCompaniesBefore = allCompaniesBefore.length;
  const verifiedBefore = allCompaniesBefore.filter((c) => c.domainVerified === true && (c.domainConfidence ?? 0) >= 85).length;
  const unverifiedBefore = allCompaniesBefore.filter((c) => !c.domainVerified || (c.domainConfidence ?? 0) < 85).length;
  const suspiciousRowsBefore = allCompaniesBefore.filter((c) => Boolean(c.companyDomain) && (!c.domainVerified || (c.domainConfidence ?? 0) < 85)).length;

  console.log(`Total Companies:                   ${totalCompaniesBefore}`);
  console.log(`Verified Domains (>=85%):           ${verifiedBefore}`);
  console.log(`Unverified / Missing:              ${unverifiedBefore}`);
  console.log(`Suspicious Non-Null Unverified:    ${suspiciousRowsBefore}\n`);

  // 2. Fetch Target IPO Issuers
  const currentIpos = await db
    .select()
    .from(iposTable)
    .where(inArray(iposTable.status, ["upcoming", "live", "closed"]));

  console.log(`Found ${currentIpos.length} Current IPO Issuers to audit and repair.\n`);

  const reportRows: RepairResultRow[] = [];
  let correctedDomainCount = 0;
  let insertedVerifiedCount = 0;
  let cleanedSuspiciousCount = 0;
  let logosRebuiltCount = 0;
  let logoDevSuccessCount = 0;
  let initialsFallbackCount = 0;

  for (const ipo of currentIpos) {
    const companyId = ipo.companyId || `comp-${ipo.id.replace(/^sme-/, "")}`;
    const [company] = await db.select().from(companiesTable).where(eq(companiesTable.id, companyId)).limit(1);

    const oldDomain = company?.companyDomain || null;
    const oldVerified = company?.domainVerified === true && (company?.domainConfidence ?? 0) >= 85;

    let sebiWebsite: string | null = null;
    let newDomain: string | null = null;
    let isVerified = false;
    let confidence = 0;
    let dbAction = "NO_CHANGE";
    let logoAction = "INITIALS_FALLBACK";

    // Skip if manual domain locked
    if (company?.manualDomainLocked && company.companyDomain) {
      sebiWebsite = company.officialWebsite;
      newDomain = company.companyDomain;
      isVerified = true;
      confidence = 100;
      dbAction = "KEEP_MANUAL_LOCK";
      logoAction = "MANUAL_LOCK";
    } else {
      // Discover & parse SEBI documents
      const sebiDocs = await SebiDocumentResolver.discoverSebiDocuments({
        ipoId: ipo.id,
        companyName: company?.legalName || ipo.name,
        symbol: ipo.symbol,
        cin: company?.cin,
        isin: company?.isin,
      });

      if (sebiDocs.length > 0) {
        const primaryDoc = sebiDocs[0];
        const dlResult = await SebiDocumentCacheService.downloadAndCacheDocument(
          primaryDoc.id,
          primaryDoc.documentUrl,
          primaryDoc.contentHash
        );

        if (dlResult.success && dlResult.buffer) {
          const parseResult = await SebiProspectusParser.parseSebiDocumentBuffer(
            primaryDoc.id,
            ipo.id,
            companyId,
            dlResult.buffer,
            primaryDoc.documentType
          );

          if (parseResult.success && parseResult.domainVerified && parseResult.extractedDomain) {
            sebiWebsite = parseResult.extractedWebsite;
            newDomain = parseResult.extractedDomain;
            isVerified = true;
            confidence = parseResult.domainConfidence;
          }
        }
      }

      // If SEBI parse did NOT yield a verified domain:
      if (!isVerified) {
        // Last-Known-Good policy: If company ALREADY had a verified good domain, keep it!
        if (oldVerified && oldDomain) {
          sebiWebsite = company?.officialWebsite || null;
          newDomain = oldDomain;
          isVerified = true;
          confidence = company?.domainConfidence || 90;
          dbAction = "KEEP_LAST_KNOWN_GOOD";
        } else {
          // If old domain was unverified / suspicious non-null: clean it up!
          if (oldDomain) {
            cleanedSuspiciousCount++;
            dbAction = "CLEANUP_SUSPICIOUS_DOMAIN_TO_NULL";

            // Save old unverified candidate in candidate audit log
            try {
              if (!dryRun) {
                await db.insert(companyDomainCandidatesTable).values({
                  id: `cand_${crypto.randomUUID()}`,
                  companyId,
                  candidateDomain: oldDomain,
                  source: "cleanup",
                  confidence: company?.domainConfidence || 0,
                  verificationStatus: "rejected",
                  failureReason: "IDENTITY_MISMATCH_OR_UNVERIFIED",
                });
              }
            } catch {}
          }
          newDomain = null;
          sebiWebsite = null;
          isVerified = false;
          confidence = 0;
        }
      }
    }

    // Apply Database Updates & History
    if (isVerified && newDomain) {
      if (oldDomain && oldDomain !== newDomain) {
        correctedDomainCount++;
        dbAction = "CORRECTED_DOMAIN";

        if (!dryRun) {
          // Insert history
          await db.insert(companyDomainHistoryTable).values({
            id: `hist_${crypto.randomUUID()}`,
            companyId,
            oldDomain,
            newDomain,
            oldSource: company?.domainSource || null,
            newSource: "SEBI_RHP_CORRECTION",
            confidence,
            reason: "SEBI RHP Verified Domain Correction",
          });

          // Invalidate old logo in company_logos
          await db
            .update(companyLogosTable)
            .set({ verificationStatus: "stale_domain" })
            .where(eq(companyLogosTable.companyId, companyId));
        }
      } else if (!oldDomain) {
        insertedVerifiedCount++;
        if (dbAction === "NO_CHANGE") dbAction = "INSERTED_VERIFIED_DOMAIN";
      }

      // Update companies table
      if (!dryRun && company) {
        await db
          .update(companiesTable)
          .set({
            officialWebsite: sebiWebsite,
            companyDomain: newDomain,
            domainVerified: true,
            domainConfidence: confidence,
            domainSource: company.domainSource || "SEBI_RHP",
            domainLastCheckedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(companiesTable.id, companyId));

        await db
          .update(iposTable)
          .set({
            companyDomain: newDomain,
            updatedAt: new Date(),
          })
          .where(eq(iposTable.id, ipo.id));
      }

      // Regenerate Logo via LogoResolver
      if (!dryRun) {
        try {
          const logoRes = await LogoResolver.resolveCompanyLogoAsync({
            id: companyId,
            name: company?.legalName || ipo.name,
            companyDomain: newDomain,
            domainVerified: true,
            domainConfidence: confidence,
            officialWebsite: sebiWebsite,
          });

          logosRebuiltCount++;
          if (logoRes.provider === "logo_dev") {
            logoDevSuccessCount++;
            logoAction = "LOGO_DEV_SUCCESS";
          } else {
            logoAction = `LOGO_${logoRes.provider.toUpperCase()}`;
          }

          if (logoRes.url) {
            await db
              .update(companiesTable)
              .set({ logoUrl: logoRes.url, logoSource: logoRes.provider })
              .where(eq(companiesTable.id, companyId));

            await db
              .update(iposTable)
              .set({ logoUrl: logoRes.url, logoSource: logoRes.provider })
              .where(eq(iposTable.id, ipo.id));
          }
        } catch {
          initialsFallbackCount++;
          logoAction = "INITIALS_FALLBACK";
        }
      }
    } else {
      // Unverified / Null cleanup in companiesTable
      if (!dryRun && company) {
        await db
          .update(companiesTable)
          .set({
            officialWebsite: null,
            companyDomain: null,
            domainVerified: false,
            domainConfidence: 0,
            updatedAt: new Date(),
          })
          .where(eq(companiesTable.id, companyId));

        await db
          .update(iposTable)
          .set({
            companyDomain: null,
            logoUrl: null,
            logoSource: "initials",
            logoVerified: false,
            updatedAt: new Date(),
          })
          .where(eq(iposTable.id, ipo.id));
      }
      initialsFallbackCount++;
      logoAction = "INITIALS_FALLBACK";
    }

    reportRows.push({
      ipoId: ipo.id,
      ipoName: ipo.name,
      legalName: company?.legalName || ipo.name,
      oldDomain,
      sebiWebsite,
      newDomain,
      verified: isVerified,
      confidence,
      dbAction,
      logoAction,
    });
  }

  // 3. AFTER REPAIR AUDIT & METRICS
  console.log("\n==================================================================================");
  console.log("CANONICAL DOMAIN REPAIR & LOGO REBUILD METRICS SUMMARY");
  console.log("==================================================================================");
  console.log(`Total Current IPO Issuers:                ${currentIpos.length}`);
  console.log(`Verified Canonical Domains:               ${reportRows.filter(r => r.verified).length}`);
  console.log(`Wrong Domains Corrected:                  ${correctedDomainCount}`);
  console.log(`Missing Verified Domains Inserted:        ${insertedVerifiedCount}`);
  console.log(`Suspicious Unverified Domains Cleaned:     ${cleanedSuspiciousCount}`);
  console.log(`Total Logos Rebuilt:                      ${logosRebuiltCount}`);
  console.log(`Logo.dev Success:                         ${logoDevSuccessCount}`);
  console.log(`Initials Fallback:                        ${initialsFallbackCount}`);
  console.log("==================================================================================\n");

  console.log("=== DETAILED PER-IPO DATABASE REPAIR REPORT ===");
  console.table(
    reportRows.slice(0, 30).map((r) => ({
      IPO: r.ipoName.slice(0, 22),
      "Old Domain": r.oldDomain || "NULL",
      "Official SEBI Website": r.sebiWebsite || "NONE",
      "New Domain": r.newDomain || "NULL",
      Verified: r.verified ? "YES" : "NO",
      Confidence: `${r.confidence}%`,
      "DB Action": r.dbAction,
      "Logo Action": r.logoAction,
    }))
  );

  if (reportRows.length > 30) {
    console.log(`... and ${reportRows.length - 30} more current IPO issuer records in database.\n`);
  }
}

if (process.env.IS_SCRIPT === "true" || process.argv[1]?.includes("repairAllCanonicalCompanyDomains")) {
  const args = process.argv.slice(2);
  const dryRunArg = args.includes("--dry-run");

  repairAllCanonicalCompanyDomains({ dryRun: dryRunArg })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Repair worker failed:", err);
      process.exit(1);
    });
}
