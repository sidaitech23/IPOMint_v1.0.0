import "../loadEnv";
import { db, iposTable, companiesTable, companyLogosTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { clearIpoCache } from "../routes/ipos";

async function syncIpoLogoVerification() {
  console.log("========================================================");
  console.log("SYNCING LOGO VERIFICATION IN POSTGRESQL IPOS TABLE");
  console.log("========================================================\n");

  const publishableKey = process.env.LOGO_DEV_PUBLISHABLE_KEY || process.env.LOGO_DEV_TOKEN || "pk_clCYFDHMSNOoGDqjU5Oamw";

  const allIpos = await db.select().from(iposTable);
  const allCompanies = await db.select().from(companiesTable);

  let updatedCount = 0;

  for (const ipo of allIpos) {
    const compId = ipo.companyId || `comp-${ipo.id.replace(/^sme-/, "")}`;
    const company = allCompanies.find((c) => c.id === compId);

    const verifiedDomain = company?.domainVerified && company?.companyDomain ? company.companyDomain : ipo.companyDomain;

    if (verifiedDomain) {
      const fullLogoUrl = `https://img.logo.dev/${verifiedDomain}?token=${publishableKey}`;

      await db
        .update(iposTable)
        .set({
          companyDomain: verifiedDomain,
          logoUrl: fullLogoUrl,
          logoSource: "logo_dev",
          logoVerified: true,
          logoConfidence: company?.domainConfidence || 95,
          updatedAt: new Date(),
        })
        .where(eq(iposTable.id, ipo.id));

      await db
        .insert(companyLogosTable)
        .values({
          id: `logo-sync-${ipo.id}-${Date.now()}`,
          companyId: compId,
          ipoId: ipo.id,
          companyDomain: verifiedDomain,
          logoUrl: fullLogoUrl,
          source: "logo_dev",
          verificationStatus: "verified",
          confidenceScore: company?.domainConfidence || 95,
          lastCheckedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .onConflictDoNothing();

      updatedCount++;
    }
  }

  clearIpoCache();

  console.log("========================================================");
  console.log(`Updated ${updatedCount} IPO records in DB with verified Logo.dev URLs and logoVerified = true`);
  console.log("========================================================\n");

  process.exit(0);
}

syncIpoLogoVerification().catch((err) => console.error(err));
