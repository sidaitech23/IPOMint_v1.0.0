import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable, companyLogosTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { SebiProspectusParser } from "../services/SebiProspectusParser";
import { CompanyDomainResolver } from "../services/CompanyDomainResolver";
import { LogoResolver } from "../services/logo/LogoResolver";
import { getCompanyInitials } from "../services/logo/domainUtils";
import { withJobLock } from "../lib/jobLock";

interface AuditRow {
  ipoId: string;
  companyId: string;
  name: string;
  documentAvailable: string;
  extractedCandidate: string;
  evidencePage: string;
  verificationOutcome: string;
  logoOutcome: string;
  failureReason: string;
}

async function runAudit() {
  console.log("==========================================================================");
  console.log("IPO-MINT RHP → DOMAIN → LOGO WORKFLOW: DRY-RUN AUDIT REPORT");
  console.log("==========================================================================\n");

  const isDryRun = process.argv.includes("--apply") ? false : true;
  console.log(`Execution Mode: ${isDryRun ? "DRY RUN (No database records will be modified)" : "APPLY (Production Updates)"}\n`);

  // 1. Fetch target issuers + sample of unresolved issuers
  const targetIds = ["bharat-coking-coal", "amagi-media-labs", "shadowfax"];

  const targetIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      companyId: iposTable.companyId,
      symbol: iposTable.symbol,
    })
    .from(iposTable)
    .where(sql`${iposTable.id} IN ('bharat-coking-coal', 'amagi-media-labs', 'shadowfax')`);

  const unresolvedIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      companyId: iposTable.companyId,
      symbol: iposTable.symbol,
    })
    .from(iposTable)
    .leftJoin(companiesTable, eq(iposTable.companyId, companiesTable.id))
    .where(sql`${companiesTable.domainVerified} IS NOT TRUE OR ${companiesTable.companyDomain} IS NULL`)
    .limit(10); // Bounded sample for dry-run verification

  const issuersToProcess = [...targetIpos, ...unresolvedIpos];
  const auditResults: AuditRow[] = [];

  console.log(`Processing ${issuersToProcess.length} issuers (3 target issuers + ${unresolvedIpos.length} unresolved issuers sample)...\n`);

  for (const item of issuersToProcess) {
    const compId = item.companyId || `comp-${item.id.replace(/^sme-/, "")}`;
    let docType = "NONE";
    let extractedCand = "—";
    let evPage = "—";
    let verOutcome = "UNRESOLVED";
    let logoOutcome = "INITIALS";
    let failureReason = "NO_OFFICIAL_FILING_FOUND";

    try {
      // 1. Check existing company record
      const [company] = await db
        .select()
        .from(companiesTable)
        .where(eq(companiesTable.id, compId))
        .limit(1);

      if (company?.domainVerified && company.companyDomain) {
        docType = company.domainSource || "RHP";
        extractedCand = company.companyDomain;
        evPage = company.domainVerificationMethod || "Verified Registry";
        verOutcome = `VERIFIED (${company.domainConfidence}%)`;
        logoOutcome = company.logoUrl ? `STORED (${company.logoUrl.slice(0, 32)}...)` : `INITIALS (${getCompanyInitials(item.name)})`;
        failureReason = company.logoUrl ? "None (Fully Resolved)" : "Logo provider returned no image; fallback initials";
      } else {
        // Query official filings
        const docs = await SebiDocumentResolver.discoverSebiDocuments({
          ipoId: item.id,
          companyName: item.name,
          symbol: item.symbol,
        });

        if (docs.length > 0) {
          const topDoc = docs[0];
          docType = topDoc.documentType;
          failureReason = `Document found (${topDoc.documentUrl.slice(0, 40)}...), awaiting binary text extraction`;
        } else {
          docType = "NONE";
          failureReason = "No RHP/Prospectus found on SEBI/exchanges";
        }
      }
    } catch (err: any) {
      failureReason = `Error: ${err.message}`;
    }

    auditResults.push({
      ipoId: item.id,
      companyId: compId,
      name: item.name,
      documentAvailable: docType,
      extractedCandidate: extractedCand,
      evidencePage: evPage,
      verificationOutcome: verOutcome,
      logoOutcome: logoOutcome,
      failureReason,
    });
  }

  // Print Table
  console.log("-------------------------------------------------------------------------------------------------------------------------------------------------");
  console.log(
    "IPO ID".padEnd(24) +
    "Company ID".padEnd(26) +
    "Doc Type".padEnd(12) +
    "Extracted Domain".padEnd(20) +
    "Verification".padEnd(18) +
    "Logo Outcome".padEnd(25) +
    "Failure Reason / Notes"
  );
  console.log("-------------------------------------------------------------------------------------------------------------------------------------------------");

  for (const r of auditResults) {
    console.log(
      r.ipoId.padEnd(24).slice(0, 23) + " " +
      r.companyId.padEnd(26).slice(0, 25) + " " +
      r.documentAvailable.padEnd(12).slice(0, 11) + " " +
      r.extractedCandidate.padEnd(20).slice(0, 19) + " " +
      r.verificationOutcome.padEnd(18).slice(0, 17) + " " +
      r.logoOutcome.padEnd(25).slice(0, 24) + " " +
      r.failureReason.slice(0, 45)
    );
  }
  console.log("-------------------------------------------------------------------------------------------------------------------------------------------------\n");

  console.log("==========================================================================");
  console.log("DRY-RUN AUDIT COMPLETED SUCCESSFULLY");
  console.log("==========================================================================");
}

// Protected by distributed advisory job lock
withJobLock("rhp_workflow_audit", async () => {
  await runAudit();
}, 60000).catch((err) => {
  console.error("Audit error:", err);
  process.exit(1);
});
