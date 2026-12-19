import "../loadEnv";
import { db, iposTable, companiesTable } from "@workspace/db";
import { inArray, eq } from "drizzle-orm";

export async function testLogoResponse() {
  console.log("Testing API response for verified logos...");
  const rows = await db
    .select({
      ipoId: iposTable.id,
      name: iposTable.name,
      legalName: companiesTable.legalName,
      officialWebsite: companiesTable.officialWebsite,
      companyDomain: companiesTable.companyDomain,
      domainVerified: companiesTable.domainVerified,
      domainConfidence: companiesTable.domainConfidence,
      companyLogoUrl: companiesTable.logoUrl,
      companyLogoSource: companiesTable.logoSource,
    })
    .from(iposTable)
    .innerJoin(companiesTable, eq(iposTable.companyId, companiesTable.id))
    .where(inArray(iposTable.id, ["sbimf", "esds-software", "sme-rays-of-belief", "innovision"]));

  console.log("Verified IPO Logo Details in Database:");
  console.table(rows);
}

testLogoResponse()
  .then(() => process.exit(0))
  .catch(err => {
    console.error(err);
    process.exit(1);
  });
