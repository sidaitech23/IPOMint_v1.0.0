import "../loadEnv";
import { IpoPipelineReconciliationService } from "../services/IpoPipelineReconciliationService";
import { db, iposTable, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

async function main() {
  const ids = ["sme-infinity-infoway", "sme-3b-films"];
  console.log("================================================================================");
  console.log("   RECONCILING TWO GENUINE SME ISSUERS (INCLUDING OLDER 2025 FILING)          ");
  console.log("================================================================================");

  for (const id of ids) {
    const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, id));
    if (!ipo) {
      console.log(`[${id}] Not found!`);
      continue;
    }

    console.log(`\nReconciling [${id}] (${ipo.name}) - Type: ${ipo.type}, Open: ${ipo.openDate}...`);
    const result = await IpoPipelineReconciliationService.reconcileIpo(id, {
      dryRun: false,
      forceRefresh: false,
    });

    console.log("Reconciliation Result:", {
      status: result.status,
      reason: result.reason,
      companyId: result.companyId,
      extractedDomain: result.extractedDomain,
      domainVerified: result.domainVerified,
      domainConfidence: result.domainConfidence,
      resolvedLogoUrl: result.resolvedLogoUrl,
      documentUrl: result.documentUrl,
    });
  }

  console.log("\n================================================================================");
  console.log("   POST-RECONCILIATION VERIFICATION                                             ");
  console.log("================================================================================");

  for (const id of ids) {
    const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, id));
    console.log(`\n[${id}]`);
    console.log(`  IPO: type=${ipo.type}, status=${ipo.status}, companyId=${ipo.companyId}, domain=${ipo.companyDomain}, logoUrl=${ipo.logoUrl}`);
    if (ipo.companyId) {
      const [comp] = await db.select().from(companiesTable).where(eq(companiesTable.id, ipo.companyId));
      if (comp) {
        console.log(`  Company: legalName="${comp.legalName}", domain=${comp.domain}, verified=${comp.domainVerified}, confidence=${comp.domainConfidence}, logoUrl=${comp.logoUrl}`);
      }
    }
    const docs = await db.select().from(ipoDocumentsTable).where(eq(ipoDocumentsTable.ipoId, id));
    console.log(`  Linked Documents (${docs.length}):`);
    for (const d of docs) {
      console.log(`    - [${d.documentType}] (${d.source}) ${d.title} -> ${d.documentUrl}`);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
