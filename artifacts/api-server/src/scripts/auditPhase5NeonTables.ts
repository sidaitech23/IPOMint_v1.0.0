import "../loadEnv";
import { db, iposTable, ipoFinancialsTable, ipoDocumentsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable, companyLogosTable, companiesTable } from "@workspace/db";
import { sql } from "drizzle-orm";

async function main() {
  console.log("=== PHASE 5: NEON DATA HEALTH & TABLE COUNTS ===");

  const ipoCount = await db.select({ count: sql<number>`count(*)::int` }).from(iposTable);
  const compCount = await db.select({ count: sql<number>`count(*)::int` }).from(companiesTable);
  const finCount = await db.select({ count: sql<number>`count(*)::int` }).from(ipoFinancialsTable);
  const docCount = await db.select({ count: sql<number>`count(*)::int` }).from(ipoDocumentsTable);
  const gmpHistCount = await db.select({ count: sql<number>`count(*)::int` }).from(ipoGmpHistoryTable);
  const subHistCount = await db.select({ count: sql<number>`count(*)::int` }).from(ipoSubscriptionHistoryTable);
  const logoCount = await db.select({ count: sql<number>`count(*)::int` }).from(companyLogosTable);

  console.log({
    ipos: ipoCount[0].count,
    companies: compCount[0].count,
    ipoFinancials: finCount[0].count,
    ipoDocuments: docCount[0].count,
    ipoGmpHistory: gmpHistCount[0].count,
    ipoSubscriptionHistory: subHistCount[0].count,
    companyLogos: logoCount[0].count,
  });

  // Check sample documents
  const sampleDocs = await db.select().from(ipoDocumentsTable).limit(5);
  console.log("\nSample Documents (first 5):", sampleDocs.map(d => ({
    id: d.id,
    ipoId: d.ipoId,
    type: d.documentType,
    url: d.documentUrl,
    title: d.title
  })));

  // Check document types distribution
  const docTypes = await db.select({
    type: ipoDocumentsTable.documentType,
    count: sql<number>`count(*)::int`
  }).from(ipoDocumentsTable).groupBy(ipoDocumentsTable.documentType);
  console.log("\nDocument Types Distribution:", docTypes);

  // Check sample financials
  const sampleFin = await db.select().from(ipoFinancialsTable).limit(5);
  console.log("\nSample Financials (first 5):", sampleFin);

  // Check sample GMP history
  const sampleGmp = await db.select().from(ipoGmpHistoryTable).limit(5);
  console.log("\nSample GMP History (first 5):", sampleGmp);

  // Check sample Subscription history
  const sampleSub = await db.select().from(ipoSubscriptionHistoryTable).limit(5);
  console.log("\nSample Subscription History (first 5):", sampleSub);

  process.exit(0);
}

main().catch(e => {
  console.error("Audit error:", e);
  process.exit(1);
});
