import "../loadEnv";
import { db, iposTable, companiesTable, ipoDocumentsTable, companyLogosTable } from "@workspace/db";
import { sql, isNull, eq } from "drizzle-orm";

async function main() {
  const [totalIpos] = await db.select({ count: sql`count(*)::int` }).from(iposTable);
  const [missingCompanyId] = await db.select({ count: sql`count(*)::int` }).from(iposTable).where(isNull(iposTable.companyId));
  const [totalCompanies] = await db.select({ count: sql`count(*)::int` }).from(companiesTable);
  const [verifiedDomains] = await db.select({ count: sql`count(*)::int` }).from(companiesTable).where(sql`domain_verified = true AND domain_confidence >= 80`);
  const [totalDocs] = await db.select({ count: sql`count(*)::int` }).from(ipoDocumentsTable);

  console.log("==========================================");
  console.log("LIVE DATABASE DIAGNOSTICS");
  console.log("==========================================");
  console.log("Total IPOs:", totalIpos?.count);
  console.log("IPOs with company_id IS NULL:", missingCompanyId?.count);
  console.log("Total companies:", totalCompanies?.count);
  console.log("Companies with verified domain (>=80):", verifiedDomains?.count);
  console.log("Total IPO documents:", totalDocs?.count);

  const bombay = await db.select().from(iposTable).where(eq(iposTable.id, "bombay-coated-and-specia")).limit(1);
  console.log("\nBombay Coated and Special Steels:", bombay[0] ? {
    id: bombay[0].id,
    name: bombay[0].name,
    companyId: bombay[0].companyId,
    companyDomain: bombay[0].companyDomain,
    logoUrl: bombay[0].logoUrl,
    logoVerified: bombay[0].logoVerified
  } : "NOT FOUND");

  const mk = await db.select().from(iposTable).where(eq(iposTable.id, "m-k-sons-fine-jewels")).limit(1);
  console.log("M.K.Sons Fine Jewels:", mk[0] ? {
    id: mk[0].id,
    name: mk[0].name,
    companyId: mk[0].companyId,
    companyDomain: mk[0].companyDomain,
    logoUrl: mk[0].logoUrl,
    logoVerified: mk[0].logoVerified
  } : "NOT FOUND");

  process.exit(0);
}

main().catch(err => {
  console.error("Diagnostic error:", err);
  process.exit(1);
});

