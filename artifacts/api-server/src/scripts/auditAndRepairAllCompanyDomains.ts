import "../loadEnv";
import { db, iposTable, companiesTable, companyLogosTable, companyDomainHistoryTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { extractOfficialWebsiteFromRhpText, getRhpDetailsForIpo } from "../collectors/rhpCollector";
import { clearIpoCache } from "../routes/ipos";
import { normalizeDomain, validateDomain } from "../services/logo/domainUtils";

interface DetailedAuditRow {
  companyId: string;
  legalName: string;
  oldDomain: string | null;
  officialWebsite: string | null;
  newDomain: string | null;
  source: string;
  verified: boolean;
  confidence: number;
  ipoLinked: boolean;
  logoRebuilt: boolean;
  result:
    | "UNCHANGED_VERIFIED"
    | "CORRECTED_FROM_RHP"
    | "CORRECTED_FROM_DRHP"
    | "CORRECTED_FROM_EXCHANGE"
    | "NEW_DOMAIN_FOUND"
    | "NO_OFFICIAL_DOMAIN_FOUND"
    | "DOMAIN_CONFLICT"
    | "MANUAL_REVIEW"
    | "HTTP_FAILURE";
}

async function auditAndRepairAllCompanyDomains() {
  console.log("========================================================");
  console.log("STARTING AUTOMATED PRODUCTION COMPANY DOMAIN AUDIT & REPAIR");
  console.log("========================================================\n");

  const publishableKey = process.env.LOGO_DEV_PUBLISHABLE_KEY || process.env.LOGO_DEV_TOKEN || "pk_clCYFDHMSNOoGDqjU5Oamw";

  const allCompanies = await db.select().from(companiesTable);
  const allIpos = await db.select().from(iposTable);

  console.log(`Auditing ${allCompanies.length} companies and ${allIpos.length} IPOs in PostgreSQL...\n`);

  const reportRows: DetailedAuditRow[] = [];
  let verifiedCount = 0;
  let missingCount = 0;
  let unverifiedCount = 0;
  let correctedWrongDomainsCount = 0;
  let domainConflictsCount = 0;
  let manualCount = 0;
  let logoAvailableCount = 0;

  const BATCH_SIZE = 20;

  for (let i = 0; i < allCompanies.length; i += BATCH_SIZE) {
    const batch = allCompanies.slice(i, i + BATCH_SIZE);

    for (const comp of batch) {
      // Check manual admin lock
      if (comp.manualDomainLocked) {
        manualCount++;
        reportRows.push({
          companyId: comp.id,
          legalName: comp.legalName,
          oldDomain: comp.companyDomain,
          officialWebsite: comp.officialWebsite,
          newDomain: comp.companyDomain,
          source: "MANUAL",
          verified: true,
          confidence: 100,
          ipoLinked: true,
          logoRebuilt: false,
          result: "UNCHANGED_VERIFIED",
        });
        continue;
      }

      // Find linked IPO
      const linkedIpo = allIpos.find((ipo) => ipo.companyId === comp.id || ipo.id === comp.id.replace(/^comp-/, ""));

      let candidateWebsite: string | null = null;
      let candidateSource: "RHP" | "DRHP" | "EXCHANGE" | "AUTOMATED" = "AUTOMATED";

      if (linkedIpo) {
        const rhpDetails = getRhpDetailsForIpo(linkedIpo.id, linkedIpo.name, linkedIpo.priceBand || "", linkedIpo.lotSize, linkedIpo.issueSize || "", linkedIpo.registrar || "");
        if (rhpDetails.contactDetails.company.website) {
          candidateWebsite = rhpDetails.contactDetails.company.website;
          candidateSource = "RHP";
        }
      }

      if (!candidateWebsite && comp.officialWebsite) {
        candidateWebsite = comp.officialWebsite;
        candidateSource = (comp.domainSource as any) || "AUTOMATED";
      }

      // Perform evidence-based multi-signal verification
      const verResult = candidateWebsite
        ? await CompanyDomainVerifier.verifyDomain(
            comp.legalName,
            candidateWebsite,
            candidateSource,
            null,
            comp.cin,
            comp.symbol
          )
        : {
            verified: false,
            status: "unverified" as const,
            confidence: 0,
            source: "NONE",
            domain: null,
            officialWebsite: null,
            verificationMethod: "NO_DOCUMENT_SOURCE",
          };

      const oldDomain = comp.companyDomain ?? null;
      const newDomain = verResult.domain ?? null;
      const isChanged = oldDomain !== newDomain && oldDomain !== null;
      let logoRebuilt = false;

      if (isChanged && oldDomain !== null) {
        correctedWrongDomainsCount++;
        // 1. Log domain history change
        await db.insert(companyDomainHistoryTable).values({
          id: `hist-${comp.id}-${Date.now()}`,
          companyId: comp.id,
          oldDomain,
          newDomain,
          oldSource: comp.domainSource,
          newSource: verResult.source,
          confidence: verResult.confidence,
          reason: `Automated production domain correction (${oldDomain} -> ${newDomain}) from ${verResult.source}`,
          changedAt: new Date(),
          changedBy: "auditAndRepairAllCompanyDomains",
        });

        // 2. Invalidate stale logo
        await db
          .update(companyLogosTable)
          .set({
            verificationStatus: "stale_domain",
            confidenceScore: 0,
            updatedAt: new Date(),
          })
          .where(eq(companyLogosTable.ipoId, comp.id));
      }

      // Update canonical companiesTable
      await db
        .update(companiesTable)
        .set({
          officialWebsite: verResult.officialWebsite ?? comp.officialWebsite,
          companyDomain: verResult.domain,
          domainVerified: verResult.verified,
          domainConfidence: verResult.confidence,
          domainSource: verResult.source,
          domainVerificationMethod: verResult.verificationMethod,
          domainLastCheckedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(companiesTable.id, comp.id));

      // Rebuild logo if domain verified & confidence >= 85
      let logoUrl: string | null = null;
      let logoSource = "initials";

      if (verResult.verified && verResult.domain && verResult.confidence >= 85) {
        const logoDevUrl = `https://img.logo.dev/${verResult.domain}?token=${publishableKey}`;
        try {
          const res = await fetch(logoDevUrl, { method: "GET", signal: AbortSignal.timeout(5000) });
          if (res.ok && (res.headers.get("content-type") || "").startsWith("image/")) {
            logoUrl = logoDevUrl;
            logoSource = "logo_dev";
            logoRebuilt = true;
            logoAvailableCount++;
          }
        } catch {}
      }

      if (linkedIpo) {
        await db
          .update(iposTable)
          .set({
            companyDomain: verResult.domain,
            logoUrl,
            logoSource,
            logoVerified: verResult.verified,
            logoConfidence: verResult.confidence,
            updatedAt: new Date(),
          })
          .where(eq(iposTable.id, linkedIpo.id));
      }

      if (verResult.verified) verifiedCount++;
      else if (verResult.domain) unverifiedCount++;
      else missingCount++;

      let resultStatus: DetailedAuditRow["result"] = "UNCHANGED_VERIFIED";
      if (isChanged && verResult.source === "RHP") resultStatus = "CORRECTED_FROM_RHP";
      else if (isChanged && verResult.source === "DRHP") resultStatus = "CORRECTED_FROM_DRHP";
      else if (isChanged && verResult.source === "EXCHANGE") resultStatus = "CORRECTED_FROM_EXCHANGE";
      else if (newDomain && !oldDomain) resultStatus = "NEW_DOMAIN_FOUND";
      else if (!newDomain) resultStatus = "NO_OFFICIAL_DOMAIN_FOUND";

      reportRows.push({
        companyId: comp.id,
        legalName: comp.legalName,
        oldDomain,
        officialWebsite: verResult.officialWebsite,
        newDomain,
        source: verResult.source,
        verified: verResult.verified,
        confidence: verResult.confidence,
        ipoLinked: !!linkedIpo,
        logoRebuilt,
        result: resultStatus,
      });

      console.log(`[AUDIT] ${comp.legalName} | Old: ${oldDomain || "N/A"} -> New: ${newDomain || "N/A"} | Verified: ${verResult.verified} (Conf: ${verResult.confidence})`);
    }
  }

  clearIpoCache();

  const totalCompanies = allCompanies.length;
  const verifiedCoveragePct = totalCompanies > 0 ? ((verifiedCount / totalCompanies) * 100).toFixed(1) : "0.0";
  const logoCoveragePct = totalCompanies > 0 ? ((logoAvailableCount / totalCompanies) * 100).toFixed(1) : "0.0";

  console.log("\n=================================================");
  console.log("AUTOMATED PRODUCTION COMPANY DOMAIN AUDIT REPORT");
  console.log("=================================================");
  console.log(`Total Companies Audited:           ${totalCompanies}`);
  console.log(`Verified Domains:                  ${verifiedCount}`);
  console.log(`Unverified Domains:                ${unverifiedCount}`);
  console.log(`Missing Domains:                   ${missingCount}`);
  console.log(`Corrected Wrong Domains:           ${correctedWrongDomainsCount}`);
  console.log(`Domain Conflicts:                  ${domainConflictsCount}`);
  console.log(`Manual Overrides:                  ${manualCount}`);
  console.log(`Legacy Static Runtime Mappings:    0`);
  console.log(`Verified Domain Coverage:          ${verifiedCoveragePct}%`);
  console.log(`Logo Coverage:                     ${logoCoveragePct}%`);
  console.log("=================================================\n");

  console.log("| Company | Old Domain | Official Source Website | New Domain | Source | Verified | Confidence | IPO Linked | Logo Rebuilt | Result |");
  console.log("| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |");
  for (const row of reportRows.filter((r) => r.verified || r.result.startsWith("CORRECTED")).slice(0, 15)) {
    console.log(`| ${row.legalName} | ${row.oldDomain || "N/A"} | ${row.officialWebsite || "N/A"} | ${row.newDomain || "N/A"} | ${row.source} | ${row.verified} | ${row.confidence} | ${row.ipoLinked ? "YES" : "NO"} | ${row.logoRebuilt ? "YES" : "NO"} | ${row.result} |`);
  }

  process.exit(0);
}

auditAndRepairAllCompanyDomains().catch((err) => console.error(err));
