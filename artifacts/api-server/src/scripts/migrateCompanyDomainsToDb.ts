import "../loadEnv";
import { db, companiesTable, iposTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import companyDomains from "../data/company_domains.json";
import { CompanyRepository } from "../services/companyRepository";
import { logger } from "../lib/logger";

async function migrateCompanyDomainsToDb() {
  console.log("========================================================");
  console.log("MIGRATING LEGACY STATIC JSON DOMAINS TO POSTGRESQL");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  console.log(`Processing ${allIpos.length} total IPO records for legacy migration...\n`);

  let countMigrated = 0;

  for (const ipo of allIpos) {
    const company = await CompanyRepository.getOrCreateCompanyForIpo({
      id: ipo.id,
      name: ipo.name,
      symbol: ipo.symbol,
      companyId: ipo.companyId,
    });

    const normKey = ipo.name.toLowerCase().trim();
    const legacyDomain = (companyDomains as Record<string, string>)[normKey];

    if (legacyDomain) {
      // Save legacy domain as UNVERIFIED with 0 confidence
      const [existingComp] = await db.select().from(companiesTable).where(eq(companiesTable.id, company.id)).limit(1);

      if (existingComp && !existingComp.domainVerified) {
        await db
          .update(companiesTable)
          .set({
            companyDomain: legacyDomain,
            officialWebsite: `https://${legacyDomain}`,
            domainVerified: false,
            domainConfidence: 0,
            domainSource: "legacy_json",
            domainLastCheckedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(companiesTable.id, company.id));

        countMigrated++;
        console.log(`[LEGACY MIGRATED] ${ipo.name} (${company.id}): domain = ${legacyDomain} (Unverified, Confidence: 0)`);
      }
    }
  }

  console.log("\n========================================================");
  console.log(`Legacy JSON Migration Complete: ${countMigrated} records seeded to PostgreSQL as UNVERIFIED (0 Confidence).`);
  console.log("========================================================\n");

  process.exit(0);
}

migrateCompanyDomainsToDb().catch((err) => console.error(err));
