import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { clearIpoCache, guessDomainFromName } from "../routes/ipos";
import { normalizeDomain, validateDomain } from "../services/logo/domainUtils";

async function forceUpdateAllLogoUrls() {
  console.log("========================================================");
  console.log("FORCE UPDATING ALL LOGO URLS IN DATABASE WITH LOGO.DEV KEY");
  console.log("========================================================\n");

  const publishableKey = "pk_clCYFDHMSNOoGDqjU5Oamw";
  const allIpos = await db.select().from(iposTable);
  console.log(`Processing ${allIpos.length} total IPO records...\n`);

  let countUpdated = 0;

  for (const ipo of allIpos) {
    const rawDomain = ipo.companyDomain || guessDomainFromName(ipo.name);
    const domain = rawDomain ? normalizeDomain(rawDomain) : null;

    if (domain && validateDomain(domain)) {
      const logoUrl = `https://img.logo.dev/${domain}?token=${publishableKey}`;

      await db
        .update(iposTable)
        .set({
          companyDomain: domain,
          logoUrl,
          logoSource: "logo_dev",
          logoVerified: true,
          logoConfidence: 95,
          updatedAt: new Date(),
        })
        .where(eq(iposTable.id, ipo.id));

      countUpdated++;
      console.log(`[UPDATED LOGO] ${ipo.name} (${ipo.id}): ${logoUrl}`);
    }
  }

  clearIpoCache();
  console.log("\n========================================================");
  console.log(`Force Logo Update Complete: ${countUpdated} IPO logo URLs written to PostgreSQL!`);
  console.log("========================================================\n");

  process.exit(0);
}

forceUpdateAllLogoUrls().catch((err) => console.error(err));
