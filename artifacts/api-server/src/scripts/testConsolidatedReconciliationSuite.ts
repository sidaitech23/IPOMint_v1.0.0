import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable } from "@workspace/db";
import { inArray } from "drizzle-orm";

const CANONICAL_TEST_IDS = [
  // Mainboard records
  "amagi-media-labs",
  "acevector",
  "bls-polymers",
  "bombay-coated-and-specia",
  "m-k-sons-fine-jewels",
  // Genuine SME records
  "sme-star-imaging-path-lab",
  "sme-3b-films",
  "sme-arunaya-organics",
];

async function main() {
  console.log("================================================================================");
  console.log("   CONSOLIDATED AUDIT OF ALL 8 RECONCILED RECORDS (MAINBOARD & SME)            ");
  console.log("================================================================================");

  const ipos = await db.select().from(iposTable).where(inArray(iposTable.id, CANONICAL_TEST_IDS));
  const companies = await db.select().from(companiesTable);
  const compMap = new Map(companies.map((c) => [c.id, c]));
  const docs = await db.select().from(ipoDocumentsTable).where(inArray(ipoDocumentsTable.ipoId, CANONICAL_TEST_IDS));
  const docsByIpo = new Map<string, typeof docs>();
  for (const d of docs) {
    const arr = docsByIpo.get(d.ipoId) || [];
    arr.push(d);
    docsByIpo.set(d.ipoId, arr);
  }

  for (const id of CANONICAL_TEST_IDS) {
    const ipo = ipos.find((i) => i.id === id);
    if (!ipo) {
      console.log(`[${id}] Record not found!`);
      continue;
    }

    const comp = ipo.companyId ? compMap.get(ipo.companyId) : null;
    const ipoDocs = docsByIpo.get(id) || [];

    console.log(`\n--------------------------------------------------------------------------------`);
    console.log(`[${ipo.id}] ${ipo.name}`);
    console.log(`--------------------------------------------------------------------------------`);
    console.log(`  Database Segment:  ${ipo.type}`);
    console.log(`  Issue Dates:       ${ipo.openDate} – ${ipo.closeDate}`);
    console.log(`  Database Status:   ${ipo.status}`);
    console.log(`  Company ID:        ${ipo.companyId || "None"}`);
    console.log(`  Canonical Domain:  ${ipo.companyDomain || "None"} (Verified: ${comp?.domainVerified ?? false}, Conf: ${comp?.domainConfidence ?? 0}%)`);
    console.log(`  Durable Logo URL:  ${ipo.logoUrl || "None"}`);
    console.log(`  Pipeline Reason:   ${ipo.pipelineReason || "N/A"}`);
    console.log(`  Linked Docs (${ipoDocs.length}):`);
    for (const d of ipoDocs) {
      console.log(`    - [${d.documentType}] (${d.source}) ${d.documentName || d.title} -> ${d.documentUrl}`);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

