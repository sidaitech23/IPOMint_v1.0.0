import "../loadEnv";
import { db, iposTable, companyLogosTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { LogoDevProvider } from "../providers/logo/LogoDevProvider";
import { clearIpoCache } from "../routes/ipos";

async function testLogoDevDirectVerification() {
  console.log("========================================================");
  console.log("TESTING LOGO.DEV DIRECT VERIFICATION WITH USER KEY");
  console.log("========================================================\n");

  const targetIds = [
    "lumino-industries",
    "esds-software",
    "priority-jewels",
    "purple-style-labs",
    "sme-phychem-technologies",
    "sme-paluck-technologies",
  ];

  const rows = await db.select().from(iposTable).where(inArray(iposTable.id, targetIds));

  for (const r of rows) {
    const domain = r.companyDomain || `${r.id.replace(/^sme-/, "")}.com`;
    const res = await LogoDevProvider.fetchLogo(domain);

    if (res && res.url && res.verified) {
      await db
        .update(iposTable)
        .set({
          companyDomain: domain,
          logoUrl: res.url,
          logoSource: "logo_dev",
          logoVerified: true,
          logoConfidence: res.confidence,
          updatedAt: new Date(),
        })
        .where(eq(iposTable.id, r.id));

      console.log(`[LOGO SUCCESS] ${r.name} (${domain}): ${res.url}`);
    } else {
      console.log(`[LOGO PENDING/FAILED] ${r.name} (${domain})`);
    }
  }

  clearIpoCache();
  console.log("\n========================================================");
  console.log("Direct Logo Verification Complete!");
  console.log("========================================================\n");

  process.exit(0);
}

testLogoDevDirectVerification().catch((err) => console.error(err));
