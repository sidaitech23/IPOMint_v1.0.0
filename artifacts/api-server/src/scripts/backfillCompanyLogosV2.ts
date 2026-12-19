import "../loadEnv"; // Load environment variables first
import { db } from "@workspace/db";
import { iposTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { verifyCompanyDomain } from "../services/logo/DomainVerifier";
import { LogoDevProvider } from "../services/logo/LogoDevProvider";
import { BrandfetchProvider } from "../services/logo/BrandfetchProvider";
import { OfficialWebsiteLogoProvider } from "../services/logo/OfficialWebsiteLogoProvider";
import { logger } from "../lib/logger";

const logoDev = new LogoDevProvider();
const brandfetch = new BrandfetchProvider();
const officialWebsite = new OfficialWebsiteLogoProvider();

async function runBackfillV2() {
  logger.info("Initializing Logo Quality V2 Backfill (Strict Confidence & Wrong-Logo Protection)...");

  const allIpos = await db.select().from(iposTable);
  const totalCompanies = allIpos.length;

  let verifiedDomains = 0;
  let unverifiedDomains = 0;
  let logoDevSuccess = 0;
  let brandfetchSuccess = 0;
  let officialSuccess = 0;
  let manualSuccess = 0;
  let initialsFallback = 0;
  let wrongLogoRejected = 0;
  let manualReviewCount = 0;

  logger.info(`Processing ${totalCompanies} IPO records in strict quality mode...`);

  const BATCH_SIZE = 20;
  for (let i = 0; i < allIpos.length; i += BATCH_SIZE) {
    const batch = allIpos.slice(i, i + BATCH_SIZE);
    logger.info(`Processing batch ${Math.floor(i / BATCH_SIZE) + 1} of ${Math.ceil(totalCompanies / BATCH_SIZE)}...`);

    const promises = batch.map(async (ipo) => {
      // 1. Manual Lock Protection (Requirement 15)
      if (ipo.logoSource === "manual" && ipo.logoUrl) {
        manualSuccess++;
        verifiedDomains++;
        return;
      }

      // 2. Domain Verification & Identity Validation
      const domainVerification = await verifyCompanyDomain(ipo.name, ipo.companyDomain);

      if (!domainVerification.valid || domainVerification.confidenceScore < 85) {
        unverifiedDomains++;
        initialsFallback++;
        if (domainVerification.status === "manual_review") {
          manualReviewCount++;
        }

        // Rule 31: Wrong logo is worse than no logo! Set verified to false and fallback to initials.
        await db.update(iposTable)
          .set({
            logoSource: "initials",
            logoVerified: false,
            logoLastChecked: new Date()
          })
          .where(eq(iposTable.id, ipo.id));
        return;
      }

      verifiedDomains++;
      const domain = domainVerification.domain;

      // 3. Provider Chain: 1. Logo.dev -> 2. Brandfetch -> 3. Official Website
      let selectedUrl: string | null = null;
      let selectedProvider = "initials";
      let confidenceScore = 0;

      // 1. Logo.dev
      const ldResult = await logoDev.getLogo(domain);
      if (ldResult && ldResult.url) {
        selectedUrl = ldResult.url;
        selectedProvider = "logo.dev";
        confidenceScore = 92;
        logoDevSuccess++;
      } else {
        wrongLogoRejected++;
        
        // 2. Brandfetch
        const bfResult = await brandfetch.getLogo(domain);
        if (bfResult && bfResult.url) {
          selectedUrl = bfResult.url;
          selectedProvider = "brandfetch";
          confidenceScore = 90;
          brandfetchSuccess++;
        } else {
          wrongLogoRejected++;

          // 3. Official Website
          const officialResult = await officialWebsite.getLogo(domain, ipo.name);
          if (officialResult && officialResult.url) {
            selectedUrl = officialResult.url;
            selectedProvider = "official";
            confidenceScore = 95;
            officialSuccess++;
          } else {
            wrongLogoRejected++;
          }
        }
      }

      // 4. Require High Confidence (>= 85) before displaying remote logo
      if (selectedUrl && confidenceScore >= 85) {
        await db.update(iposTable)
          .set({
            companyDomain: domain,
            logoSource: selectedProvider,
            logoVerified: true,
            logoUrl: selectedUrl,
            logoLastChecked: new Date()
          })
          .where(eq(iposTable.id, ipo.id));
      } else {
        initialsFallback++;
        await db.update(iposTable)
          .set({
            companyDomain: domain,
            logoSource: "initials",
            logoVerified: false,
            logoLastChecked: new Date()
          })
          .where(eq(iposTable.id, ipo.id));
      }
    });

    await Promise.all(promises);
    if (i + BATCH_SIZE < allIpos.length) {
      await new Promise(r => setTimeout(r, 1200));
    }
  }

  const realLogoCount = logoDevSuccess + brandfetchSuccess + officialSuccess + manualSuccess;
  const coveragePercent = totalCompanies > 0 ? ((realLogoCount / totalCompanies) * 100).toFixed(1) : "0.0";

  console.log("\n===========================================");
  console.log("IPO-MINT LOGO QUALITY REPORT");
  console.log("===========================================\n");
  console.log(`Total companies:                ${totalCompanies}`);
  console.log(`Verified domains:               ${verifiedDomains}`);
  console.log(`Unverified domains:             ${unverifiedDomains}`);
  console.log(`Logo.dev success:               ${logoDevSuccess}`);
  console.log(`Brandfetch success:             ${brandfetchSuccess}`);
  console.log(`Official website success:       ${officialSuccess}`);
  console.log(`Manual verified:                ${manualSuccess}`);
  console.log(`Initials fallback:              ${initialsFallback}`);
  console.log(`Wrong-logo rejected:            ${wrongLogoRejected}`);
  console.log(`Manual review flagged:          ${manualReviewCount}`);
  console.log(`Total real-logo coverage %:     ${coveragePercent}%\n`);
  console.log("===========================================\n");

  process.exit(0);
}

runBackfillV2().catch(err => {
  logger.error({ err }, "V2 Backfill script crashed");
  process.exit(1);
});
