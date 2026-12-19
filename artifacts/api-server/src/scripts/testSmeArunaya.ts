import "../loadEnv";
import { IpoPipelineReconciliationService } from "../services/IpoPipelineReconciliationService";
import { db, iposTable, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

async function main() {
  const id = "sme-arunaya-organics";
  console.log(`Reconciling [${id}]...`);
  const result = await IpoPipelineReconciliationService.reconcileIpo(id, {
    dryRun: false,
    forceRefresh: false,
  });
  console.log("Reconciliation Result:", result);

  const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, id));
  console.log("Updated IPO record:", {
    id: ipo.id,
    name: ipo.name,
    type: ipo.type,
    status: ipo.status,
    companyId: ipo.companyId,
    domain: ipo.companyDomain,
    logoUrl: ipo.logoUrl,
  });

  if (ipo.companyId) {
    const [comp] = await db.select().from(companiesTable).where(eq(companiesTable.id, ipo.companyId));
    console.log("Updated Company record:", {
      id: comp.id,
      legalName: comp.legalName,
      domain: comp.domain,
      domainVerified: comp.domainVerified,
      domainConfidence: comp.domainConfidence,
      logoUrl: comp.logoUrl,
    });
  }

  const docs = await db.select().from(ipoDocumentsTable).where(eq(ipoDocumentsTable.ipoId, id));
  console.log(`Linked documents (${docs.length}):`);
  for (const d of docs) {
    console.log(`  - [${d.documentType}] ${d.documentName} -> ${d.documentUrl}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

