import "../loadEnv";
import { db, companiesTable, iposTable } from "@workspace/db";
import { sql, eq, isNotNull } from "drizzle-orm";

async function reportMetrics() {
  const [totalComp] = await db.select({ count: sql<number>`count(*)` }).from(companiesTable);
  const [totalIpos] = await db.select({ count: sql<number>`count(*)` }).from(iposTable);
  const [verifiedCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(companiesTable)
    .where(eq(companiesTable.domainVerified, true));
  const [populatedDomainCount] = await db
    .select({ count: sql<number>`count(*)` })
    .from(companiesTable)
    .where(isNotNull(companiesTable.companyDomain));

  console.log("Neon DB Current Metrics:");
  console.log(`- Total Companies: ${totalComp.count}`);
  console.log(`- Total IPOs: ${totalIpos.count}`);
  console.log(`- Verified Canonical Domains: ${verifiedCount.count}`);
  console.log(`- Companies with Populated Domain Fields: ${populatedDomainCount.count}`);

  const verifiedRows = await db
    .select({
      id: companiesTable.id,
      name: companiesTable.displayName,
      domain: companiesTable.companyDomain,
      confidence: companiesTable.domainConfidence,
      source: companiesTable.domainSource,
    })
    .from(companiesTable)
    .where(eq(companiesTable.domainVerified, true));

  console.log("\nVerified Companies in Neon DB:");
  console.table(verifiedRows);

  process.exit(0);
}

reportMetrics().catch(console.error);
