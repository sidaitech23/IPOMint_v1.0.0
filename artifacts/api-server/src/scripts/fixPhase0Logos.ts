import "../loadEnv";
import { db, companiesTable, iposTable, companyLogosTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { LogoResolver } from "../services/logo/LogoResolver";
import crypto from "crypto";

export async function fixPhase0Logos() {
  console.log("========================================================");
  console.log("FIXING PHASE 0 VERIFIED COMPANY LOGOS (SBI & ESDS)");
  console.log("========================================================\n");

  const verifiedCompanies = await db
    .select()
    .from(companiesTable)
    .where(eq(companiesTable.domainVerified, true));

  for (const comp of verifiedCompanies) {
    if (!comp.companyDomain || (comp.domainConfidence ?? 0) < 85) continue;

    console.log(`Processing verified company: ${comp.legalName} (${comp.companyDomain})`);

    const logoRes = await LogoResolver.resolveCompanyLogoAsync({
      id: comp.id,
      name: comp.legalName,
      companyDomain: comp.companyDomain,
      domainVerified: comp.domainVerified,
      domainConfidence: comp.domainConfidence,
    });

    console.log(`  -> LogoResolver output: url=${logoRes.url}, provider=${logoRes.provider}, confidence=${logoRes.confidence}`);

    const logoUrl = logoRes.url || null;
    const logoSource = logoRes.provider;

    // Update companiesTable
    await db
      .update(companiesTable)
      .set({
        logoUrl,
        logoSource,
        logoConfidence: logoRes.confidence,
        updatedAt: new Date(),
      })
      .where(eq(companiesTable.id, comp.id));

    // Update linked iposTable records
    const updatedIpos = await db
      .update(iposTable)
      .set({
        logoUrl,
        logoSource,
        companyDomain: comp.companyDomain,
        updatedAt: new Date(),
      })
      .where(eq(iposTable.companyId, comp.id))
      .returning();

    console.log(`  -> Updated ${updatedIpos.length} linked IPO records in iposTable.`);
  }

  console.log("\n========================================================");
  console.log("VERIFYING POST-FIX DATABASE STATE FOR ALL VERIFIED COMPANIES");
  console.log("========================================================");

  const updatedCompanies = await db
    .select()
    .from(companiesTable)
    .where(eq(companiesTable.domainVerified, true));

  for (const c of updatedCompanies) {
    const ipos = await db.select().from(iposTable).where(eq(iposTable.companyId, c.id));
    console.log(`\nCompany: ${c.legalName}`);
    console.log(`  Domain: ${c.companyDomain} (Verified: ${c.domainVerified}, Confidence: ${c.domainConfidence}%)`);
    console.log(`  Company LogoUrl: ${c.logoUrl}`);
    console.log(`  Company LogoSource: ${c.logoSource}`);
    for (const ipo of ipos) {
      console.log(`  Linked IPO (${ipo.id}): logoUrl=${ipo.logoUrl}, logoSource=${ipo.logoSource}`);
    }
  }
}

if (process.env.IS_SCRIPT === "true") {
  fixPhase0Logos()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
