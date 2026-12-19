import "../loadEnv";
import {
  db,
  companiesTable,
  iposTable,
  companyDomainCandidatesTable,
  companyDomainHistoryTable,
  companyAliasesTable,
  ipoDocumentsTable,
} from "@workspace/db";
import { eq, and, or, inArray, sql } from "drizzle-orm";
import { OfficialCompanyWebsiteResolver } from "../services/OfficialCompanyWebsiteResolver";
import { OfficialIpoDocumentResolver } from "../services/OfficialIpoDocumentResolver";
import { LogoResolver } from "../services/logo/LogoResolver";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { NseClient } from "../services/NseClient";
import { normalizeCompanyName } from "../services/logo/domainUtils";
import { logger } from "../lib/logger";
import crypto from "crypto";

export interface CurrentRepairOptions {
  dryRun?: boolean;
}

export interface DetailedUnresolvedRow {
  company: string;
  ipoStatus: string;
  documentFound: string;
  parseResult: string;
  websiteCandidate: string;
  nseBseResult: string;
  verifiedDomain: string;
  failureReason: string;
}

export async function withRetry<T>(fn: () => Promise<T>, maxRetries = 3, delayMs = 500): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: any) {
      attempt++;
      if (attempt >= maxRetries) throw err;
      await new Promise((r) => setTimeout(r, delayMs * attempt));
    }
  }
}

export async function repairCurrentCompanyDomains(options: CurrentRepairOptions = {}) {
  const { dryRun = false } = options;

  console.log("\n=============================================================");
  console.log("PRODUCTION CURRENT IPO ISSUERS DOMAIN & LOGO REPAIR WORKER");
  console.log(`DryRun: ${dryRun}`);
  console.log("=============================================================\n");

  // 1. DATA CONTAMINATION & ENTITY CLASSIFICATION AUDIT
  console.log("--- 1. EXECUTING DATA CONTAMINATION & ENTITY CLASSIFICATION AUDIT ---");
  const allCompanies = await db.select().from(companiesTable);
  
  for (const comp of allCompanies) {
    const nameUpper = (comp.legalName || comp.displayName || "").toUpperCase();
    let entityType = "IPO_ISSUER";

    if (nameUpper.includes("SBI FUNDS") || nameUpper.includes("MUTUAL FUND") || nameUpper.includes("NIPPON INDIA") || nameUpper.includes("HDFC MUTUAL")) {
      entityType = "FUND";
    } else if (nameUpper.includes(".CO.ZA") || nameUpper.includes(".FR") || nameUpper.includes(".COM") || nameUpper.includes(".IN") && nameUpper.length > 20 && !nameUpper.includes("LIMITED")) {
      entityType = "SOURCE_CONTAMINATION";
    } else if (nameUpper === "NSE" || nameUpper === "BSE" || nameUpper === "SEBI") {
      entityType = "EXCHANGE";
    }

    if (comp.entityType !== entityType && !dryRun) {
      await db
        .update(companiesTable)
        .set({ entityType })
        .where(eq(companiesTable.id, comp.id));
    }
  }

  // Populate known brand aliases in company_aliases table
  const knownAliases = [
    { companyId: "comp-rays-of-belief", alias: "Mom's Belief", aliasType: "BRAND_NAME" },
    { companyId: "comp-deepa-jewellers", alias: "Deepa Jewellers", aliasType: "LEGAL_NAME_VARIANT" },
    { companyId: "comp-purple-style-labs", alias: "Pernia's Pop-Up Shop", aliasType: "BRAND_NAME" },
  ];

  for (const ka of knownAliases) {
    const existing = await db
      .select()
      .from(companyAliasesTable)
      .where(and(eq(companyAliasesTable.companyId, ka.companyId), eq(companyAliasesTable.alias, ka.alias)));
    if (existing.length === 0 && !dryRun) {
      await db.insert(companyAliasesTable).values({
        id: `alias_${crypto.randomUUID()}`,
        companyId: ka.companyId,
        alias: ka.alias,
        aliasType: ka.aliasType,
        source: "CURATED_MAPPING",
        verified: true,
      });
    }
  }

  // 2. QUERY CURRENT IPO ISSUERS (P0 Live, P1 Upcoming, P2 Closed)
  const currentIpos = await db
    .select()
    .from(iposTable)
    .where(sql`LOWER(${iposTable.status}) IN ('upcoming', 'live', 'closed') AND NOT LOWER(${iposTable.status}) LIKE '%listed%'`);

  console.log(`Found ${currentIpos.length} Current IPO Issuers (Upcoming, Live, Closed).`);

  let beforeVerified = 0;
  for (const ipo of currentIpos) {
    if (ipo.companyId) {
      const comp = allCompanies.find((c) => c.id === ipo.companyId);
      if (comp && comp.domainVerified && (comp.domainConfidence ?? 0) >= 85 && comp.companyDomain) {
        beforeVerified++;
      }
    }
  }

  console.log(`\nBEFORE REPAIR METRICS:`);
  console.log(`Total Current IPO Issuers:  ${currentIpos.length}`);
  console.log(`Verified Domain Count:     ${beforeVerified}`);
  console.log(`Unresolved Count:          ${currentIpos.length - beforeVerified}`);
  console.log(`Before Verified Coverage:  ${((beforeVerified / (currentIpos.length || 1)) * 100).toFixed(1)}%\n`);

  const unresolvedTableRows: DetailedUnresolvedRow[] = [];

  let afterVerified = 0;
  let noDocumentCount = 0;
  let downloadFailureCount = 0;
  let parseFailureCount = 0;
  let identityMismatchCount = 0;
  let manualReviewCount = 0;

  // 3. EXECUTE REPAIR PIPELINE FOR CURRENT IPO ISSUERS
  for (const ipo of currentIpos) {
    console.log(`\n>>> Processing Current IPO: ${ipo.name} (Status: ${ipo.status}, ID: ${ipo.id})`);

    // A. Audit IPO -> Company linking
    let linkedComp = allCompanies.find((c) => c.id === ipo.companyId);

    if (!linkedComp) {
      // Find matching company by name
      const normIpoName = normalizeCompanyName(ipo.name);
      linkedComp = allCompanies.find((c) => normalizeCompanyName(c.legalName) === normIpoName || normalizeCompanyName(c.displayName) === normIpoName);

      if (linkedComp && !dryRun) {
        await db
          .update(iposTable)
          .set({ companyId: linkedComp.id })
          .where(eq(iposTable.id, ipo.id));
        console.log(`  -> Linked IPO ${ipo.id} to company ${linkedComp.id} (${linkedComp.legalName})`);
      }
    }

    const companyId = linkedComp?.id || `comp-${ipo.id}`;
    const legalName = linkedComp?.legalName || ipo.name;
    const brandName = linkedComp?.brandName || null;

    // Check if company already has a verified alias
    const aliases = await db
      .select()
      .from(companyAliasesTable)
      .where(eq(companyAliasesTable.companyId, companyId));
    const effectiveBrandName = brandName || (aliases.find((a) => a.aliasType === "BRAND_NAME")?.alias) || null;

    // B. Resolve Official Documents
    const docs = await OfficialIpoDocumentResolver.resolveOfficialIpoDocuments(ipo.id, null, null);
    const primaryDoc = docs[0];

    let documentFoundStr = primaryDoc ? `${primaryDoc.documentType} (${primaryDoc.source})` : "NO_DOCUMENT";

    // C. Execute Official Website Resolution
    const res = await OfficialCompanyWebsiteResolver.resolveCompanyWebsite({
      ipoId: ipo.id,
      companyId,
      legalName,
      brandName: effectiveBrandName,
      cin: linkedComp?.cin,
      isin: linkedComp?.isin,
      symbol: ipo.symbol,
      exchange: ipo.exchange,
      rhpUrl: primaryDoc?.documentType === "RHP" ? primaryDoc.documentUrl : null,
      drhpUrl: primaryDoc?.documentType === "DRHP" ? primaryDoc.documentUrl : null,
    });

    let nseBseResult = "NOT_ATTEMPTED";

    // D. NSE / BSE Fallback if document extraction yields no candidate
    if (!res.verified && ipo.symbol) {
      try {
        const nseDetails = await NseClient.fetchIpoSubscription(ipo.symbol);
        if (nseDetails && nseDetails.companyName) {
          nseBseResult = `NSE_MATCH (${nseDetails.companyName})`;
        } else {
          nseBseResult = "NSE_LOOKUP_FAILED";
        }
      } catch {
        nseBseResult = "NSE_LOOKUP_FAILED";
      }
    }

    let finalFailureReason = res.failureReason || "NO_DOCUMENT_OR_OFFICIAL_URL";

    if (!res.verified) {
      if (!primaryDoc) {
        finalFailureReason = "NO_RHP_REFERENCE";
      } else if (res.status === "NO_WEBSITE_IN_DOCUMENT") {
        finalFailureReason = "WEBSITE_LABEL_NOT_FOUND";
      } else if (res.status === "IDENTITY_MISMATCH") {
        finalFailureReason = "IDENTITY_MISMATCH";
      } else if (res.confidence > 0 && res.confidence < 85) {
        finalFailureReason = "WEBSITE_CANDIDATE_FOUND_BUT_REJECTED";
      }
    }

    if (res.verified && res.domain) {
      afterVerified++;
      console.log(`  -> SUCCESS VERIFIED DOMAIN: ${res.domain} (${res.confidence}% confidence)`);

      // Re-trigger Logo resolution for newly verified domain
      if (!dryRun) {
        await LogoResolver.resolveAndSaveLogo({
          id: ipo.id,
          name: legalName,
          companyDomain: res.domain,
          domainVerified: true,
          domainConfidence: res.confidence,
          officialWebsite: res.officialWebsite,
        });
      }
    } else {
      if (finalFailureReason === "NO_RHP_REFERENCE" || finalFailureReason === "NO_LINKED_IPO") {
        noDocumentCount++;
      } else if (finalFailureReason.includes("DOWNLOAD") || finalFailureReason.includes("RESPONSE")) {
        downloadFailureCount++;
      } else if (finalFailureReason === "WEBSITE_LABEL_NOT_FOUND") {
        parseFailureCount++;
      } else if (finalFailureReason === "IDENTITY_MISMATCH") {
        identityMismatchCount++;
      } else {
        manualReviewCount++;
      }

      unresolvedTableRows.push({
        company: legalName.substring(0, 32),
        ipoStatus: ipo.status,
        documentFound: documentFoundStr,
        parseResult: res.status,
        websiteCandidate: res.candidateDomain || "NULL",
        nseBseResult,
        verifiedDomain: "NULL",
        failureReason: finalFailureReason,
      });
    }
  }

  // 4. PRINT AFTER REPAIR METRICS AND UNRESOLVED TABLE
  console.log("\n=============================================================");
  console.log("AFTER REPAIR METRICS FOR CURRENT IPO ISSUERS");
  console.log("=============================================================");
  console.log(`Total Current IPO Issuers:    ${currentIpos.length}`);
  console.log(`Verified Domain Count:       ${afterVerified}`);
  console.log(`Unresolved / Fallback Count: ${currentIpos.length - afterVerified}`);
  console.log(`Verified Domain Coverage %:  ${((afterVerified / (currentIpos.length || 1)) * 100).toFixed(1)}%\n`);

  console.log("=============================================================");
  console.log("MANDATORY CURRENT UNRESOLVED ISSUERS FAILURE BREAKDOWN TABLE");
  console.log("=============================================================");
  console.table(unresolvedTableRows);

  // 5. RUN FINAL DATABASE VERIFICATION QUERY
  console.log("\n=============================================================");
  console.log("FINAL DATABASE VERIFICATION QUERY RESULT (POSTGRESQL NEON)");
  console.log("=============================================================");
  const finalDbState = await db.execute(sql`
    SELECT
        i.id AS ipo_id,
        i.name,
        i.status,
        c.legal_name,
        c.official_website,
        c.company_domain,
        c.domain_verified,
        c.domain_confidence,
        c.domain_source
    FROM ipos i
    LEFT JOIN companies c ON c.id = i.company_id
    WHERE LOWER(i.status) IN ('upcoming', 'live', 'closed') AND NOT LOWER(i.status) LIKE '%listed%'
    ORDER BY i.status, i.name;
  `);
  console.table(finalDbState.rows);
}

if (process.env.IS_SCRIPT === "true") {
  repairCurrentCompanyDomains()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
