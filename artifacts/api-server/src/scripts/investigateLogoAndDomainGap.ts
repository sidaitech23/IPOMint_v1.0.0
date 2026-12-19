import "../loadEnv";
import {
  db,
  companiesTable,
  companyLogosTable,
  companyDomainHistoryTable,
  companyDomainCandidatesTable,
  iposTable,
  ipoDocumentsTable,
  ipoSourceDataTable,
} from "@workspace/db";
import { eq, inArray, sql } from "drizzle-orm";

export async function investigatePhase0() {
  console.log("========================================================");
  console.log("PHASE 0 DETAILED INSPECTION");
  console.log("========================================================\n");

  const targetDomains = ["sbimf.com", "esds.co.in", "innovision.co.in", "momsbelief.com"];

  const companies = await db
    .select()
    .from(companiesTable)
    .where(sql`${companiesTable.companyDomain} IN ('sbimf.com', 'esds.co.in', 'innovision.co.in', 'momsbelief.com')`);

  for (const c of companies) {
    console.log(`\n>>> COMPANY: ${c.legalName} (${c.id})`);
    console.log(`    Domain: ${c.companyDomain}`);
    console.log(`    Verified: ${c.domainVerified}`);
    console.log(`    Confidence: ${c.domainConfidence}%`);
    console.log(`    Source: ${c.domainSource}`);
    console.log(`    Logo URL in companiesTable: ${c.logoUrl}`);
    console.log(`    Logo Source in companiesTable: ${c.logoSource}`);

    const logos = await db
      .select()
      .from(companyLogosTable)
      .where(eq(companyLogosTable.companyId, c.id));
    
    console.log(`    company_logos rows count: ${logos.length}`);
    for (const l of logos) {
      console.log(`      - logoUrl: ${l.logoUrl}`);
      console.log(`      - source: ${l.source}`);
      console.log(`      - verificationStatus: ${l.verificationStatus}`);
      console.log(`      - confidenceScore: ${l.confidenceScore}`);
    }

    const ipos = await db
      .select()
      .from(iposTable)
      .where(eq(iposTable.companyId, c.id));
    for (const ipo of ipos) {
      console.log(`    ipos row (id: ${ipo.id}):`);
      console.log(`      - ipo.logoUrl: ${ipo.logoUrl}`);
      console.log(`      - ipo.logoSource: ${ipo.logoSource}`);
      console.log(`      - ipo.companyDomain: ${ipo.companyDomain}`);
    }
  }
}

if (process.env.IS_SCRIPT === "true") {
  investigatePhase0()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
