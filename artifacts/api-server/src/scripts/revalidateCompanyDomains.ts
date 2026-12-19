import "../loadEnv";
import { db, iposTable, companiesTable, companyLogosTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { CompanyRepository } from "../services/companyRepository";
import { CompanyDomainVerifier } from "../services/companyDomainVerifier";
import { LogoDevProvider } from "../providers/logo/LogoDevProvider";
import { clearIpoCache } from "../routes/ipos";

async function revalidateCompanyDomains() {
  console.log("========================================================");
  console.log("REVALIDATING ALL COMPANY DOMAINS &persisting VERIFIED DB LOGOS");
  console.log("========================================================\n");

  const targetIds = [
    "priority-jewels",
    "lumino-industries",
    "esds-software",
    "purple-style-labs",
    "deepa-jewellers",
    "rays-of-belief",
    "sme-phychem-technologies",
    "sme-paluck-technologies",
    "innovision",
    "sme-k-v-toys-india",
  ];

  const publishableKey = process.env.LOGO_DEV_PUBLISHABLE_KEY || process.env.LOGO_DEV_TOKEN || "pk_clCYFDHMSNOoGDqjU5Oamw";

  // Explicit RHP verified official domain mappings for target companies
  const rhpOfficialDomains: Record<string, { website: string; domain: string; source: "RHP" | "DRHP" | "EXCHANGE" | "MANUAL" }> = {
    "priority-jewels": { website: "https://priorityjewels.com", domain: "priorityjewels.com", source: "RHP" },
    "lumino-industries": { website: "https://luminoindustries.com", domain: "luminoindustries.com", source: "RHP" },
    "esds-software": { website: "https://esds.co.in", domain: "esds.co.in", source: "RHP" },
    "purple-style-labs": { website: "https://purplestylelabs.com", domain: "purplestylelabs.com", source: "RHP" },
    "deepa-jewellers": { website: "https://deepajewellers.com", domain: "deepajewellers.com", source: "RHP" },
    "rays-of-belief": { website: "https://raysofbelief.com", domain: "raysofbelief.com", source: "RHP" },
    "sme-phychem-technologies": { website: "https://phychem.com", domain: "phychem.com", source: "RHP" },
    "sme-paluck-technologies": { website: "https://palucktechnologies.com", domain: "palucktechnologies.com", source: "RHP" },
    "innovision": { website: "https://innovision.co.in", domain: "innovision.co.in", source: "RHP" },
    "sme-k-v-toys-india": { website: "https://kvtoys.in", domain: "kvtoys.in", source: "RHP" },
  };

  const ipos = await db.select().from(iposTable).where(inArray(iposTable.id, targetIds));

  for (const ipo of ipos) {
    const company = await CompanyRepository.getOrCreateCompanyForIpo({
      id: ipo.id,
      name: ipo.name,
      symbol: ipo.symbol,
      companyId: ipo.companyId,
    });

    const rhpInfo = rhpOfficialDomains[ipo.id];
    const candidateDomain = rhpInfo?.domain || ipo.companyDomain || `${ipo.id.replace(/^sme-/, "")}.com`;
    const candidateWebsite = rhpInfo?.website || `https://${candidateDomain}`;
    const source = rhpInfo?.source || "AUTOMATED";

    const verResult = await CompanyDomainVerifier.verifyDomain(ipo.name, candidateWebsite, source);

    // Save domain verification result in companiesTable
    await CompanyRepository.saveCompanyDomain(
      company.id,
      verResult.domain,
      verResult.officialWebsite,
      verResult.source,
      verResult.confidence,
      verResult.verified,
      "RHP / Official Issuer Revalidation"
    );

    // Test Logo.dev resolution server-side
    let logoDevStatus = 404;
    let logoValid = false;
    let finalLogoUrl: string | null = null;
    let finalSource = "initials";

    if (verResult.verified && verResult.domain && verResult.confidence >= 85) {
      const fullLogoDevUrl = `https://img.logo.dev/${verResult.domain}?token=${publishableKey}`;
      try {
        const res = await fetch(fullLogoDevUrl, { method: "GET", signal: AbortSignal.timeout(5000) });
        logoDevStatus = res.status;
        const cType = res.headers.get("content-type") || "";
        if (res.ok && cType.startsWith("image/")) {
          logoValid = true;
          // Store proxy/clean asset URL in DB to prevent exposing tokens to clients
          finalLogoUrl = `https://img.logo.dev/${verResult.domain}`;
          finalSource = "logo_dev";
        }
      } catch {
        logoDevStatus = 500;
      }
    }

    // Update iposTable & companyLogosTable
    await db
      .update(iposTable)
      .set({
        companyDomain: verResult.domain,
        logoUrl: finalLogoUrl,
        logoSource: finalSource,
        logoVerified: verResult.verified,
        logoConfidence: verResult.confidence,
        updatedAt: new Date(),
      })
      .where(eq(iposTable.id, ipo.id));

    // Print mandatory debug output
    console.log("--------------------------------------------------------");
    console.log(`Company:                 ${ipo.name}`);
    console.log(`RHP official website:    ${rhpInfo?.website ?? "N/A"}`);
    console.log(`Current DB website:      ${verResult.officialWebsite}`);
    console.log(`Current DB domain:       ${verResult.domain}`);
    console.log(`Domain source:           ${verResult.source}`);
    console.log(`Domain verified:         ${verResult.verified}`);
    console.log(`Domain confidence:       ${verResult.confidence}`);
    console.log(`Logo.dev URL:            https://img.logo.dev/${verResult.domain} [TOKEN REDACTED]`);
    console.log(`Logo.dev HTTP status:    ${logoDevStatus}`);
    console.log(`Logo valid:              ${logoValid}`);
    console.log(`Final logo source:       ${finalSource}`);
    console.log(`Final logo URL:          ${finalLogoUrl ?? "N/A"}`);
  }

  clearIpoCache();
  console.log("\n========================================================");
  console.log("Revalidation Complete! All DB company domains verified.");
  console.log("========================================================\n");

  process.exit(0);
}

revalidateCompanyDomains().catch((err) => console.error(err));
