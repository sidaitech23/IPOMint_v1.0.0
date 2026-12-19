import "../loadEnv";
import { db, iposTable, companiesTable, companyLogosTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { CompanyRepository } from "../services/companyRepository";
import { clearIpoCache } from "../routes/ipos";

async function rebuildCompanyLogos() {
  console.log("========================================================");
  console.log("REBUILDING LOGOS FROM AUTHORITATIVE POSTGRESQL DOMAINS");
  console.log("========================================================\n");

  const publishableKey = process.env.LOGO_DEV_PUBLISHABLE_KEY || process.env.LOGO_DEV_TOKEN || "pk_clCYFDHMSNOoGDqjU5Oamw";
  const allIpos = await db.select().from(iposTable);

  let rebuiltCount = 0;
  let skippedCount = 0;

  for (const ipo of allIpos) {
    if (ipo.logoSource === "manual" && ipo.logoVerified) {
      skippedCount++;
      continue;
    }

    const companyId = ipo.companyId || `comp-${ipo.id.replace(/^sme-/, "")}`;
    const verifiedDomain = await CompanyRepository.getVerifiedDomain(companyId);

    if (verifiedDomain) {
      const logoDevUrl = `https://img.logo.dev/${verifiedDomain}?token=${publishableKey}`;
      try {
        const res = await fetch(logoDevUrl, { method: "GET", signal: AbortSignal.timeout(5000) });
        if (res.ok && (res.headers.get("content-type") || "").startsWith("image/")) {
          await db
            .update(iposTable)
            .set({
              companyDomain: verifiedDomain,
              logoUrl: logoDevUrl,
              logoSource: "logo_dev",
              logoVerified: true,
              logoConfidence: 95,
              updatedAt: new Date(),
            })
            .where(eq(iposTable.id, ipo.id));

          await db
            .insert(companyLogosTable)
            .values({
              id: `logo-${ipo.id}-${Date.now()}`,
              ipoId: ipo.id,
              companyDomain: verifiedDomain,
              logoUrl: logoDevUrl,
              source: "logo_dev",
              verificationStatus: "verified",
              confidenceScore: 95,
              lastCheckedAt: new Date(),
              createdAt: new Date(),
              updatedAt: new Date(),
            })
            .onConflictDoNothing();

          rebuiltCount++;
          console.log(`[LOGO REBUILT] ${ipo.name}: domain = ${verifiedDomain} -> Logo.dev OK`);
        }
      } catch (err: any) {
        console.warn(`[LOGO FAIL] ${ipo.name} (${verifiedDomain}): ${err.message}`);
      }
    }
  }

  clearIpoCache();

  console.log("\n========================================================");
  console.log(`Logo Rebuild Complete: ${rebuiltCount} logos rebuilt from verified DB domains.`);
  console.log("========================================================\n");

  process.exit(0);
}

rebuildCompanyLogos().catch((err) => console.error(err));
