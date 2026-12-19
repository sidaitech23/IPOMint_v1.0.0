import "../loadEnv";
import { db, iposTable, companyLogosTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { LogoDevProvider } from "../providers/logo/LogoDevProvider";
import { clearIpoCache } from "../routes/ipos";
import { deriveDomainFromCompanyName } from "../services/logo/domainUtils";

async function backfillHighConfidenceLogos() {
  console.log("========================================================");
  console.log("BACKFILLING HIGH-CONFIDENCE LOGOS USING LOGO.DEV API");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  console.log(`Processing ${allIpos.length} total IPO records for logo verification...\n`);

  let countSuccess = 0;
  let countFailed = 0;

  for (const ipo of allIpos) {
    const domain = ipo.companyDomain || deriveDomainFromCompanyName(ipo.name);
    if (!domain) {
      countFailed++;
      continue;
    }

    const logoResult = await LogoDevProvider.fetchLogo(domain);
    if (logoResult && logoResult.url && logoResult.verified) {
      countSuccess++;

      // 1. Update ipos table
      await db
        .update(iposTable)
        .set({
          companyDomain: domain,
          logoUrl: logoResult.url,
          logoSource: "logo_dev",
          logoVerified: true,
          logoConfidence: logoResult.confidence,
          updatedAt: new Date(),
        })
        .where(eq(iposTable.id, ipo.id));

      // 2. Upsert company_logos table
      await db
        .insert(companyLogosTable)
        .values({
          id: `${ipo.id}-logo-${Date.now()}`,
          ipoId: ipo.id,
          companyDomain: domain,
          logoUrl: logoResult.url,
          source: "logo_dev",
          verificationStatus: "verified",
          confidenceScore: logoResult.confidence,
          lastCheckedAt: new Date(),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: companyLogosTable.ipoId,
          set: {
            companyDomain: domain,
            logoUrl: logoResult.url,
            source: "logo_dev",
            verificationStatus: "verified",
            confidenceScore: logoResult.confidence,
            lastCheckedAt: new Date(),
            updatedAt: new Date(),
          },
        });

      console.log(`[LOGO VERIFIED] ${ipo.name} (${ipo.id}): ${logoResult.url} (Confidence: ${logoResult.confidence}%)`);
    } else {
      countFailed++;
    }
  }

  clearIpoCache();
  console.log("\n========================================================");
  console.log(`Logo Backfill Complete: ${countSuccess} verified high-confidence logos saved to PostgreSQL!`);
  console.log("========================================================\n");

  process.exit(0);
}

backfillHighConfidenceLogos().catch((err) => console.error(err));
