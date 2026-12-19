import "../loadEnv";
import assert from "assert";
import { db, iposTable, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { IpoPipelineReconciliationService } from "../services/IpoPipelineReconciliationService";
import { SebiDocumentResolver } from "../services/SebiDocumentResolver";
import { OfficialCompanyWebsiteResolver } from "../services/OfficialCompanyWebsiteResolver";
import { CompanyRepository } from "../services/companyRepository";

async function runTargetedReconciliation() {
  console.log("================================================================================");
  console.log("   TARGETED RECONCILIATION TEST: 6 CANONICAL RECORDS (3 MAINBOARD, 3 SME)      ");
  console.log("================================================================================\n");

  const targetIds = [
    { id: "amagi-media-labs", label: "Mainboard: Amagi Media Labs", expectedDomain: "amagi.com" },
    { id: "acevector", label: "Mainboard: Acevector Limited", expectedDomain: null },
    { id: "bls-polymers", label: "Mainboard: BLS Polymers Limited", expectedDomain: null },
    { id: "bombay-coated-and-specia", label: "SME: Bombay Coated and Special Steels", expectedDomain: "bcsspl.in" },
    { id: "sme-star-imaging-path-lab", label: "SME: Star Imaging & Path Lab Limited", expectedDomain: null },
    { id: "m-k-sons-fine-jewels", label: "SME: M. K. Sons Fine Jewels", expectedDomain: "mkjewels.in" },
  ];

  for (const target of targetIds) {
    console.log(`\n--------------------------------------------------------------------------------`);
    console.log(`Processing: [${target.id}] - ${target.label}`);
    console.log(`--------------------------------------------------------------------------------`);

    try {
      const outcome = await IpoPipelineReconciliationService.reconcileIpo(target.id, { dryRun: false });
      console.log(`Outcome Status:   ${outcome.pipelineStatus}`);
      console.log(`Pipeline Reason:  ${outcome.pipelineReason}`);
      console.log(`Company ID:       ${outcome.companyId}`);
      console.log(`Document URL:     ${outcome.documentUrl || "None"}`);
      console.log(`Extracted Domain: ${outcome.extractedDomain || "None"} (Verified: ${outcome.domainVerified}, Confidence: ${outcome.domainConfidence})`);
      console.log(`Resolved Logo:    ${outcome.logoUrl || "None"} (Verified: ${outcome.logoVerified})`);
    } catch (err: any) {
      console.error(`Error processing ${target.id}:`, err);
    }
  }

  console.log("\n================================================================================");
  console.log("   POST-RECONCILIATION VERIFICATION                                             ");
  console.log("================================================================================\n");

  for (const target of targetIds) {
    const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, target.id));
    let comp = null;
    if (ipo?.companyId) {
      [comp] = await db.select().from(companiesTable).where(eq(companiesTable.id, ipo.companyId));
    }
    const docs = await db.select().from(ipoDocumentsTable).where(eq(ipoDocumentsTable.ipoId, target.id));

    console.log(`[${target.id}]`);
    console.log(`  IPO: status=${ipo?.status}, companyId=${ipo?.companyId}, domain=${ipo?.companyDomain}, logoUrl=${ipo?.logoUrl}`);
    console.log(`  Company: legalName="${comp?.legalName}", domain=${comp?.companyDomain}, verified=${comp?.domainVerified}, confidence=${comp?.domainConfidence}, logoUrl=${comp?.logoUrl}`);
    console.log(`  Linked Documents (${docs.length}):`);
    for (const d of docs) {
      console.log(`    - [${d.documentType}] (${d.source}) ${d.documentName} -> ${d.documentUrl}`);
    }
  }
}

runTargetedReconciliation().then(() => {
  console.log("\nTargeted reconciliation complete.");
  process.exit(0);
}).catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

